import logging
from datetime import date
from math import ceil
import re
from typing import Any

from sqlalchemy.orm import Session

from app.schemas.ai import (
    AIHealthResponse,
    CategorySuggestionLLMOutput,
    CategorySuggestionRequest,
    CategorySuggestionResponse,
    DeterministicSpendingMetrics,
    NaturalLanguageQueryPlan,
    NaturalLanguageQueryRequest,
    NaturalLanguageQueryResponse,
    SpendingExplanationLLMOutput,
    SpendingExplanationRequest,
    SpendingExplanationResponse,
)
from app.schemas.transaction import Category
from app.services.ai.client import AIServiceError, OllamaClient
from app.services.ai.context import execute_safe_query_plan, get_user_spending_context
from app.services.ai.prompts import (
    CATEGORY_SUGGESTION_SYSTEM_PROMPT,
    NL_QUERY_SYSTEM_PROMPT,
    SPENDING_EXPLANATION_SYSTEM_PROMPT,
    build_category_suggestion_prompt,
    build_nl_query_prompt,
    build_spending_explanation_prompt,
)
from app.services.ai.sanitizer import sanitize_untrusted_text

logger = logging.getLogger("kharchaklick.ai")

_KEYWORD_CATEGORY_MAP: list[tuple[Category, tuple[str, ...]]] = [
    ("Food", ("coffee", "cafe", "lunch", "dinner", "breakfast", "restaurant", "swiggy", "zomato", "grocery", "groceries", "pizza", "tea", "snack", "food")),
    ("Transport", ("uber", "ola", "metro", "bus", "train", "auto", "cab", "fuel", "petrol", "diesel", "parking", "toll")),
    ("Shopping", ("amazon", "flipkart", "myntra", "mall", "clothes", "shoes", "electronics", "store", "shopping")),
    ("Bills", ("electricity", "water", "internet", "wifi", "broadband", "recharge", "mobile", "rent", "bill", "gas", "emi")),
    ("Education", ("tuition", "course", "udemy", "coursera", "book", "books", "college", "school", "exam", "fee")),
    ("Entertainment", ("netflix", "spotify", "movie", "cinema", "pvr", "game", "concert", "prime", "hotstar")),
    ("Health", ("pharmacy", "medicine", "doctor", "hospital", "clinic", "dental", "gym", "health", "lab")),
    ("Travel", ("flight", "airline", "hotel", "airbnb", "booking", "trip", "vacation", "makemytrip", "resort")),
]


def _fallback_suggest_category(description: str, merchant: str | None) -> CategorySuggestionResponse:
    combined = f"{description} {merchant or ''}".lower()
    for category, keywords in _KEYWORD_CATEGORY_MAP:
        if any(keyword in combined for keyword in keywords):
            return CategorySuggestionResponse(
                suggested_category=category,
                confidence=0.65,
                reasoning=f"Matched keyword heuristic for category '{category}'.",
                source="fallback",
                model=None,
            )
    return CategorySuggestionResponse(
        suggested_category="Other",
        confidence=0.4,
        reasoning="No specific category keyword matched; defaulted to 'Other'.",
        source="fallback",
        model=None,
    )


def _fallback_spending_explanation(
    period: str,
    metrics: DeterministicSpendingMetrics,
) -> SpendingExplanationLLMOutput:
    if metrics.transaction_count == 0:
        return SpendingExplanationLLMOutput(
            summary=f"No transactions were recorded for this {period} period.",
            key_observations=["No income or expense activity is available in the selected timeframe."],
            actionable_tips=["Log your income and expenses to generate detailed AI-powered explanations."],
        )

    observations = [
        f"Total income is INR {metrics.total_income} and total expenses are INR {metrics.total_expenses}.",
        f"Net balance for the period is INR {metrics.net_balance} across {metrics.transaction_count} transactions.",
    ]
    if metrics.top_category:
        observations.append(
            f"Highest spending category is {metrics.top_category} at INR {metrics.top_category_amount}."
        )
    if metrics.budget_overruns:
        observations.append(
            f"Budget overruns detected in: {', '.join(metrics.budget_overruns)}."
        )

    tips = ["Review your top spending category regularly to stay aligned with monthly goals."]
    if metrics.budget_overruns:
        tips.append("Adjust spending in overrun categories or revise monthly budget allocations.")
    elif metrics.net_balance > 0:
        tips.append("Consider allocating a portion of your positive net balance toward savings.")

    return SpendingExplanationLLMOutput(
        summary=(
            f"During this {period} period, you recorded INR {metrics.total_expenses} in expenses "
            f"and INR {metrics.total_income} in income, resulting in a net balance of INR {metrics.net_balance}."
        ),
        key_observations=observations[:5],
        actionable_tips=tips[:4],
    )


def _fallback_parse_query(sanitized_query: str) -> NaturalLanguageQueryPlan:
    lowered = sanitized_query.lower()

    intent: str = "summary"
    if any(word in lowered for word in ("compare", "comparison", "versus", " vs ", "compared")) or ("this month" in lowered and "last month" in lowered):
        intent = "period_comparison"
    elif any(word in lowered for word in ("budget", "limit", "overrun")):
        intent = "budget_status"
    elif any(word in lowered for word in ("biggest", "largest", "highest value", "most expensive")):
        intent = "top_transactions"
    elif any(word in lowered for word in ("category", "categories", "breakdown", "top", "most")) or "where did" in lowered:
        intent = "category_breakdown"
    elif any(word in lowered for word in ("list", "show", "recent", "transactions", "purchases")):
        intent = "list_transactions"

    matched_category: Category | None = None
    for category, keywords in _KEYWORD_CATEGORY_MAP:
        if category.lower() in lowered or any(kw in lowered for kw in keywords):
            matched_category = category
            break

    period: str | None = None
    if "today" in lowered or "daily" in lowered:
        period = "daily"
    elif "week" in lowered:
        period = "weekly"
    elif "month" in lowered:
        period = "monthly"

    tx_type: str | None = None
    if "income" in lowered or "earned" in lowered or "salary" in lowered:
        tx_type = "income"
    elif "spent" in lowered or "spend" in lowered or "expense" in lowered:
        tx_type = "expense"

    return NaturalLanguageQueryPlan(
        intent=intent,  # type: ignore[arg-type]
        category=matched_category,
        transaction_type=tx_type,  # type: ignore[arg-type]
        period=period,  # type: ignore[arg-type]
    )


def _format_nl_answer(intent: str, data: dict[str, Any]) -> str:
    if intent == "period_comparison":
        current = data.get("current_period", "current month")
        previous = data.get("previous_period", "previous month")
        current_expenses = data.get("current_expenses", "0.00")
        previous_expenses = data.get("previous_expenses", "0.00")
        change = data.get("expense_change_percentage")
        if change is None:
            comparison = "There is no previous-period expense baseline to calculate a percentage change."
        else:
            direction = "higher" if float(change) > 0 else "lower" if float(change) < 0 else "unchanged"
            comparison = f"Expenses are {abs(float(change))}% {direction}."
        return (
            f"Your expenses for {current} were INR {current_expenses}, compared with "
            f"INR {previous_expenses} for {previous}. {comparison}"
        )

    if intent == "budget_status":
        count = data.get("budget_count", 0)
        if count == 0:
            return f"No budgets are configured for {data.get('month')}."
        overruns = data.get("overrun_categories", [])
        if overruns:
            return f"Found {count} budget(s) for {data.get('month')}; overrun detected in: {', '.join(overruns)}."
        return f"All {count} budget(s) for {data.get('month')} are within their limits."

    if intent == "category_breakdown":
        cats = data.get("categories", [])
        if not cats:
            return "No category spending found for the selected filters."
        top = cats[0]
        return (
            f"Total spending is INR {data.get('total')}. "
            f"Top category is {top['category']} at INR {top['amount']} ({top['percentage']}%)."
        )

    if intent == "top_transactions":
        items = data.get("transactions", [])
        if not items:
            return "No matching expenses were found for the selected period."
        highlights = "; ".join(
            f"{item['description']} ({item['category']}): INR {item['amount']}"
            for item in items[:5]
        )
        return f"Your largest recorded expenses are: {highlights}."

    if intent == "list_transactions":
        count = data.get("total_matching_count", 0)
        if count == 0:
            return "No matching transactions were found."
        return f"Found {count} matching transaction(s) totaling INR {data.get('total_amount')}."

    return (
        f"Summary: Income INR {data.get('total_income', '0.00')}, "
        f"Expenses INR {data.get('total_expenses', '0.00')}, "
        f"Net Balance INR {data.get('net_balance', '0.00')} "
        f"across {data.get('transaction_count', 0)} transaction(s)."
    )


class AIService:
    """Centralised AI orchestration layer with controlled backend context and safe fallbacks."""

    def __init__(self, client: OllamaClient | None = None) -> None:
        self.client = client or OllamaClient()

    def get_health(self) -> AIHealthResponse:
        return AIHealthResponse(**self.client.check_health())

    def suggest_category(self, request: CategorySuggestionRequest) -> CategorySuggestionResponse:
        safe_desc = sanitize_untrusted_text(request.description, max_length=255)
        safe_merchant = sanitize_untrusted_text(request.merchant, max_length=120) if request.merchant else None
        user_prompt = build_category_suggestion_prompt(
            description=safe_desc,
            merchant=safe_merchant,
            amount=request.amount,
            transaction_type=request.transaction_type,
        )

        try:
            ai_result = self.client.generate_structured(
                system_prompt=CATEGORY_SUGGESTION_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_model=CategorySuggestionLLMOutput,
                operation="suggest_category",
            )
            return CategorySuggestionResponse(
                suggested_category=ai_result.suggested_category,
                confidence=ai_result.confidence,
                reasoning=sanitize_untrusted_text(ai_result.reasoning, max_length=300),
                source="ai",
                model=self.client.model,
            )
        except AIServiceError as exc:
            logger.warning("Falling back to deterministic category suggestion: reason=%s", type(exc).__name__)
            return _fallback_suggest_category(safe_desc, safe_merchant)

    def explain_spending(
        self,
        db: Session,
        user_id: int,
        request: SpendingExplanationRequest,
    ) -> SpendingExplanationResponse:
        context = get_user_spending_context(
            db=db,
            user_id=user_id,
            start_date=request.start_date,
            end_date=request.end_date,
            period=request.period,
            reference_date=request.reference_date,
        )
        metrics: DeterministicSpendingMetrics = context["metrics"]
        period_label: str = context["period"]

        if metrics.transaction_count == 0:
            fallback = _fallback_spending_explanation(period_label, metrics)
            return SpendingExplanationResponse(
                period=period_label,
                start_date=context["start_date"],
                end_date=context["end_date"],
                metrics=metrics,
                summary=fallback.summary,
                key_observations=fallback.key_observations,
                actionable_tips=fallback.actionable_tips,
                source="fallback",
                model=None,
            )

        user_prompt = build_spending_explanation_prompt(
            period=period_label,
            metrics=metrics,
            categories=context["categories"],
        )

        try:
            ai_result = self.client.generate_structured(
                system_prompt=SPENDING_EXPLANATION_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_model=SpendingExplanationLLMOutput,
                operation="explain_spending",
            )
            return SpendingExplanationResponse(
                period=period_label,
                start_date=context["start_date"],
                end_date=context["end_date"],
                metrics=metrics,
                # Financial figures in the user-facing summary must come from
                # deterministic backend calculations, never model-generated text.
                summary=_fallback_spending_explanation(period_label, metrics).summary,
                key_observations=[sanitize_untrusted_text(obs, max_length=250) for obs in ai_result.key_observations],
                actionable_tips=[sanitize_untrusted_text(tip, max_length=250) for tip in ai_result.actionable_tips],
                source="ai",
                model=self.client.model,
            )
        except AIServiceError as exc:
            logger.warning("Falling back to deterministic spending explanation: reason=%s", type(exc).__name__)
            fallback = _fallback_spending_explanation(period_label, metrics)
            return SpendingExplanationResponse(
                period=period_label,
                start_date=context["start_date"],
                end_date=context["end_date"],
                metrics=metrics,
                summary=fallback.summary,
                key_observations=fallback.key_observations,
                actionable_tips=fallback.actionable_tips,
                source="fallback",
                model=None,
            )

    @staticmethod
    def _is_financial_data_lookup(message: str) -> bool:
        """Route requests for the user's recorded figures through deterministic queries."""
        lowered = message.lower()
        indicators = (
            "how much", "how many", "total ", "spent", "income", "net balance",
            "transactions", "transaction", "category breakdown", "top category",
            "budget status", "over budget", "compare", "last month", "this month",
            "where did my", "what are my expenses", "show my expenses",
        )
        return any(term in lowered for term in indicators)

    @staticmethod
    def _is_greeting(message: str) -> bool:
        normalized = message.lower().strip(" .,!?")
        return normalized in {"hi", "hello", "hey", "hi mitra", "hello mitra", "hey mitra", "good morning", "good afternoon", "good evening"}

    @staticmethod
    def _is_capabilities_question(message: str) -> bool:
        lowered = message.lower()
        return any(phrase in lowered for phrase in (
            "what can you help", "what can you do", "how can you help",
            "what do you do", "your features", "what are your features",
        ))

    @staticmethod
    def _is_spending_analysis_request(message: str) -> bool:
        lowered = message.lower()
        return any(phrase in lowered for phrase in (
            "analyse my spending", "analyze my spending", "spending habits",
            "analyse my expenses", "analyze my expenses", "spending pattern",
            "spending patterns", "where am i spending",
        ))

    @staticmethod
    def _is_savings_goal_request(message: str) -> bool:
        lowered = message.lower()
        return any(word in lowered for word in ("save", "saving", "savings")) and any(
            word in lowered for word in ("month", "monthly", "every month", "goal", "₹", "rs", "inr")
        )

    def chat_response(
        self,
        db: Session,
        user_id: int,
        message: str,
        history: list[dict[str, str]] | None = None,
    ) -> NaturalLanguageQueryResponse:
        """Answer naturally, routing financial facts through deterministic data access."""
        safe_message = sanitize_untrusted_text(message, max_length=300)
        if self._is_greeting(safe_message):
            return NaturalLanguageQueryResponse(
                query=safe_message,
                intent="conversation",
                filters_applied={},
                answer="Hi! I'm Mitra, your KharchaKlick money companion. I can help you understand your spending, track budgets, find saving opportunities, compare months, and answer questions about your recorded transactions. What would you like to explore?",
                data={},
                source="fallback",
                model=None,
            )
        if self._is_capabilities_question(safe_message):
            return NaturalLanguageQueryResponse(
                query=safe_message,
                intent="conversation",
                filters_applied={},
                answer="I can summarise your income and expenses, break spending down by category, spot patterns, check budgets, compare months, find large or recent transactions, and help build a realistic savings plan. Ask me about your KharchaKlick records or a money goal.",
                data={},
                source="fallback",
                model=None,
            )
        if (
            self._is_financial_data_lookup(safe_message)
            and not self._is_spending_analysis_request(safe_message)
            and not self._is_savings_goal_request(safe_message)
        ):
            return self.answer_query(
                db=db,
                user_id=user_id,
                request=NaturalLanguageQueryRequest(query=safe_message),
            )

        context = get_user_spending_context(
            db=db,
            user_id=user_id,
            period="monthly",
            reference_date=date.today(),
        )
        metrics: DeterministicSpendingMetrics = context["metrics"]
        categories = context.get("categories", [])[:5]
        category_summary = "\n".join(
            f"- {item['category']}: INR {item['amount']} "
            f"({item['percentage']}% of recorded expenses; {item['transaction_count']} transactions)"
            for item in categories
        ) or "- No expense categories recorded"

        if self._is_spending_analysis_request(safe_message):
            task_prompt = (
                "Analyse the user's recorded spending for the current calendar month. "
                "Identify the largest category and its share, distinguish observations from suggestions, "
                "and give at most three specific practical actions. Do not call a category excessive or "
                "significant without a meaningful comparison. If there is too little history, say so. "
                "Do not invent trends: this context contains one month's data, not historical patterns. "
                "Do not repeat generic advice. Keep the answer under 180 words.\n\n"
            )
        elif self._is_savings_goal_request(safe_message):
            task_prompt = (
                "Evaluate the user’s stated total savings target and timeline, not a monthly target unless they explicitly say so. Calculate the required monthly contribution from the target and number of months. Compare it with recorded monthly income, expenses, and net balance, but do not treat net balance as disposable income. Do not assume unrecorded income. If recorded income is zero or missing, state that no income is recorded and ask what amount they can actually set aside monthly. If the required contribution is above the recorded net balance, explain the gap honestly. Offer only proportionate ideas grounded in the category breakdown. Give a short calculation and one focused follow-up if needed. Keep under 180 words.\n\n"
            )
        else:
            task_prompt = (
                "Answer the user's actual question directly. Use the financial context only if relevant. "
                "Do not volunteer a spending summary when the user did not ask for one. Keep the answer "
                "concise (under 120 words), and ask at most one focused follow-up.\n\n"
            )

        finance_context = (
            f"Verified records for current month ({context['period']}):\n"
            f"- Recorded income: INR {metrics.total_income}\n"
            f"- Recorded expenses: INR {metrics.total_expenses}\n"
            f"- Net balance (recorded income minus recorded expenses): INR {metrics.net_balance}\n"
            f"- Transaction count: {metrics.transaction_count}\n"
            f"- Expense categories:\n{category_summary}\n"
            f"- Budget overruns: {', '.join(metrics.budget_overruns) if metrics.budget_overruns else 'none recorded'}"
        )
        system_prompt = (
            "You are Mitra, the practical and friendly personal-finance companion inside KharchaKlick. "
            "Answer the user's latest message, not a different question. The financial figures below are "
            "verified database aggregates for the signed-in user; never change, extrapolate, or invent "
            "them. The recorded net balance is not necessarily disposable income. A missing or zero "
            "recorded income value does not prove the user has no income. Do not claim multi-month trends "
            "from one month of data. Avoid filler, repeated tips, unsolicited summaries, and unfinished "
            "sentences. Use Indian rupees (₹), clear arithmetic, and plain language.\n\n"
            + task_prompt + finance_context
        )
        messages = [{"role": "system", "content": system_prompt}]
        if history:
            messages.extend(
                {"role": item["role"], "content": sanitize_untrusted_text(item["content"], max_length=1000)}
                for item in history[-8:]
                if item.get("role") in {"user", "assistant"} and isinstance(item.get("content"), str)
            )
        messages.append({"role": "user", "content": safe_message})

        try:
            answer = self.client.generate_text(messages, operation="mitra_conversation")
            source: str = "ai"
            used_model: str | None = self.client.model
        except AIServiceError as exc:
            logger.warning("Mitra conversation fallback: reason=%s", type(exc).__name__)
            if self._is_spending_analysis_request(safe_message):
                answer = (
                    f"For the current month, recorded expenses are ₹{metrics.total_expenses} "
                    f"across {metrics.transaction_count} transactions. Category breakdown: "
                    + (", ".join(
                        f"{item['category']} ₹{item['amount']} ({item['percentage']}%)"
                        for item in categories
                    ) or "no expenses recorded")
                    + ". I can't generate deeper AI commentary right now."
                )
            elif self._is_savings_goal_request(safe_message):
                goal_match = re.search(r"₹[ ]*([0-9,]+)[ ]+over[ ]+([0-9]+)[ ]+months", safe_message, re.IGNORECASE)
                if goal_match:
                    target = int(goal_match.group(1).replace(",", ""))
                    months = int(goal_match.group(2))
                    monthly_target = ceil(target / months)
                    if metrics.total_income <= 0:
                        feasibility = "No income is recorded for this month, so I can't verify affordability. What amount can you genuinely set aside each month?"
                    elif monthly_target > max(metrics.net_balance, 0):
                        feasibility = f"That is above your current recorded net balance of ₹{metrics.net_balance}; the goal may need a longer timeline or a smaller target."
                    else:
                        feasibility = f"It is below your current recorded net balance of ₹{metrics.net_balance}, but that balance is not necessarily disposable income. Check upcoming bills before committing."
                    answer = (
                        f"Your target is ₹{target:,} over {months} months, which requires about ₹{monthly_target:,} per month. "
                        f"This month's recorded income is ₹{metrics.total_income} and expenses are ₹{metrics.total_expenses}. "
                        f"{feasibility} Review your actual available amount before setting the goal."
                    )
                else:
                    answer = (
                        f"This month, recorded income is ₹{metrics.total_income}, expenses are ₹{metrics.total_expenses}, "
                        f"and net balance is ₹{metrics.net_balance}. Share your target amount and timeline so I can calculate "
                        "the monthly contribution and assess it against your recorded activity."
                    )
            else:
                answer = "I'm having trouble reaching my AI service right now. Please try again in a moment."
            source = "fallback"
            used_model = None

        return NaturalLanguageQueryResponse(
            query=safe_message,
            intent="conversation",
            filters_applied={},
            answer=sanitize_untrusted_text(answer, max_length=2000),
            data={
                "period": context["period"],
                "transaction_count": metrics.transaction_count,
                "total_income": str(metrics.total_income),
                "total_expenses": str(metrics.total_expenses),
                "net_balance": str(metrics.net_balance),
                "categories": categories,
            },
            source=source,  # type: ignore[arg-type]
            model=used_model,
        )

    def answer_query(
        self,
        db: Session,
        user_id: int,
        request: NaturalLanguageQueryRequest,
    ) -> NaturalLanguageQueryResponse:
        safe_query = sanitize_untrusted_text(request.query, max_length=300)
        ref_date = request.reference_date or date.today()
        user_prompt = build_nl_query_prompt(query=safe_query, reference_date=ref_date)

        source: str = "ai"
        used_model: str | None = self.client.model
        try:
            plan = self.client.generate_structured(
                system_prompt=NL_QUERY_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                response_model=NaturalLanguageQueryPlan,
                operation="nl_query_plan",
            )
        except AIServiceError as exc:
            logger.warning("Falling back to deterministic NL query parser: reason=%s", type(exc).__name__)
            plan = _fallback_parse_query(safe_query)
            source = "fallback"
            used_model = None

        query_result = execute_safe_query_plan(
            db=db,
            user_id=user_id,
            plan=plan,
            reference_date=ref_date,
        )
        answer = _format_nl_answer(plan.intent, query_result["data"])
        if plan.intent == "summary" and plan.period == "monthly":
            answer = f"For {ref_date.strftime('%B %Y')}, {answer}"

        return NaturalLanguageQueryResponse(
            query=safe_query,
            intent=plan.intent,
            filters_applied=query_result["filters_applied"],
            answer=answer,
            data=query_result["data"],
            source=source,  # type: ignore[arg-type]
            model=used_model,
        )
