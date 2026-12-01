from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.dates import get_month_range, resolve_date_range, to_decimal
from app.models.budget import Budget
from app.models.transaction import Transaction
from app.schemas.ai import DeterministicSpendingMetrics, NaturalLanguageQueryPlan
from app.services.ai.sanitizer import sanitize_untrusted_text


def _build_date_filters(start_date: date | None, end_date: date | None) -> list:
    filters = []
    if start_date is not None:
        filters.append(Transaction.transaction_date >= datetime.combine(start_date, time.min))
    if end_date is not None:
        filters.append(
            Transaction.transaction_date < datetime.combine(end_date + timedelta(days=1), time.min)
        )
    return filters


def get_user_spending_context(
    db: Session,
    user_id: int,
    start_date: date | None = None,
    end_date: date | None = None,
    period: str | None = "monthly",
    reference_date: date | None = None,
) -> dict[str, Any]:
    """
    Controlled backend data-access function for AI spending explanations.
    Always scoped strictly to the authenticated user_id using deterministic SQL aggregation.
    """
    eff_start, eff_end = resolve_date_range(
        start_date=start_date,
        end_date=end_date,
        period=period,
        reference_date=reference_date,
    )
    period_label = period or ("custom" if (eff_start or eff_end) else "all")
    date_filters = _build_date_filters(eff_start, eff_end)

    total_income = to_decimal(
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(
            Transaction.user_id == user_id,
            Transaction.transaction_type == "income",
            *date_filters,
        )
        .scalar()
    )
    total_expenses = to_decimal(
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(
            Transaction.user_id == user_id,
            Transaction.transaction_type == "expense",
            *date_filters,
        )
        .scalar()
    )
    tx_count = (
        db.query(func.count(Transaction.id))
        .filter(Transaction.user_id == user_id, *date_filters)
        .scalar()
        or 0
    )

    category_rows = (
        db.query(
            Transaction.category,
            func.sum(Transaction.amount).label("category_amount"),
            func.count(Transaction.id).label("tx_count"),
        )
        .filter(
            Transaction.user_id == user_id,
            Transaction.transaction_type == "expense",
            *date_filters,
        )
        .group_by(Transaction.category)
        .order_by(func.sum(Transaction.amount).desc())
        .all()
    )

    categories: list[dict[str, Any]] = []
    for row in category_rows:
        amount = to_decimal(row.category_amount)
        pct = round(float((amount / total_expenses) * 100), 2) if total_expenses > 0 else 0.0
        categories.append(
            {
                "category": row.category,
                "amount": str(amount),
                "percentage": pct,
                "transaction_count": row.tx_count,
            }
        )

    top_category = categories[0]["category"] if categories else None
    top_category_amount = to_decimal(categories[0]["amount"]) if categories else Decimal("0.00")

    # Check active budgets for the reference month (always scoped to user_id)
    ref = reference_date or eff_end or eff_start or date.today()
    month_start, month_end = get_month_range(ref.year, ref.month)
    budgets = (
        db.query(Budget)
        .filter(
            Budget.user_id == user_id,
            Budget.month == ref.month,
            Budget.year == ref.year,
        )
        .all()
    )
    budget_overruns: list[str] = []
    for budget in budgets:
        b_query = db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(
            Transaction.user_id == user_id,
            Transaction.transaction_type == "expense",
            Transaction.transaction_date >= month_start,
            Transaction.transaction_date <= month_end,
        )
        if budget.category is not None:
            b_query = b_query.filter(Transaction.category == budget.category)
        spent = to_decimal(b_query.scalar())
        if spent > budget.amount:
            budget_overruns.append(budget.category or "Overall")

    metrics = DeterministicSpendingMetrics(
        total_income=total_income,
        total_expenses=total_expenses,
        net_balance=(total_income - total_expenses).quantize(Decimal("0.01")),
        transaction_count=tx_count,
        top_category=top_category,
        top_category_amount=top_category_amount,
        budget_overruns=budget_overruns,
    )

    return {
        "period": period_label,
        "start_date": eff_start,
        "end_date": eff_end,
        "metrics": metrics,
        "categories": categories,
    }


def execute_safe_query_plan(
    db: Session,
    user_id: int,
    plan: NaturalLanguageQueryPlan,
    reference_date: date | None = None,
) -> dict[str, Any]:
    """
    Execute a strictly validated, whitelisted query plan against the database
    for the authenticated user_id only.
    """
    eff_start, eff_end = resolve_date_range(
        start_date=plan.start_date,
        end_date=plan.end_date,
        period=plan.period,
        reference_date=reference_date,
    )
    filters_applied = {
        "category": plan.category,
        "payment_method": plan.payment_method,
        "transaction_type": plan.transaction_type,
        "start_date": eff_start.isoformat() if eff_start else None,
        "end_date": eff_end.isoformat() if eff_end else None,
        "period": plan.period,
    }

    base_filters: list = [Transaction.user_id == user_id]
    base_filters.extend(_build_date_filters(eff_start, eff_end))
    if plan.category is not None:
        base_filters.append(Transaction.category == plan.category)
    if plan.payment_method is not None:
        base_filters.append(Transaction.payment_method == plan.payment_method)

    if plan.intent == "period_comparison":
        ref = reference_date or date.today()
        current_start, current_end = get_month_range(ref.year, ref.month)
        if ref.month == 1:
            previous_year, previous_month = ref.year - 1, 12
        else:
            previous_year, previous_month = ref.year, ref.month - 1
        previous_start, previous_end = get_month_range(previous_year, previous_month)

        def period_totals(start: datetime, end: datetime) -> tuple[Decimal, Decimal]:
            period_filters = [
                Transaction.user_id == user_id,
                Transaction.transaction_date >= start,
                Transaction.transaction_date <= end,
            ]
            if plan.category is not None:
                period_filters.append(Transaction.category == plan.category)
            if plan.payment_method is not None:
                period_filters.append(Transaction.payment_method == plan.payment_method)
            income_value = to_decimal(
                db.query(func.coalesce(func.sum(Transaction.amount), 0))
                .filter(*period_filters, Transaction.transaction_type == "income")
                .scalar()
            )
            expense_value = to_decimal(
                db.query(func.coalesce(func.sum(Transaction.amount), 0))
                .filter(*period_filters, Transaction.transaction_type == "expense")
                .scalar()
            )
            if plan.transaction_type == "income":
                expense_value = Decimal("0.00")
            elif plan.transaction_type == "expense":
                income_value = Decimal("0.00")
            return income_value, expense_value

        current_income, current_expenses = period_totals(current_start, current_end)
        previous_income, previous_expenses = period_totals(previous_start, previous_end)
        expense_delta = (current_expenses - previous_expenses).quantize(Decimal("0.01"))
        income_delta = (current_income - previous_income).quantize(Decimal("0.01"))
        expense_pct = (
            round(float((expense_delta / previous_expenses) * 100), 2)
            if previous_expenses > 0 else None
        )
        income_pct = (
            round(float((income_delta / previous_income) * 100), 2)
            if previous_income > 0 else None
        )
        return {
            "filters_applied": {
                **filters_applied,
                "comparison": "current_month_vs_previous_month",
            },
            "data": {
                "current_period": f"{ref.year:04d}-{ref.month:02d}",
                "previous_period": f"{previous_year:04d}-{previous_month:02d}",
                "current_income": str(current_income),
                "previous_income": str(previous_income),
                "income_change_amount": str(income_delta),
                "income_change_percentage": income_pct,
                "current_expenses": str(current_expenses),
                "previous_expenses": str(previous_expenses),
                "expense_change_amount": str(expense_delta),
                "expense_change_percentage": expense_pct,
            },
        }

    if plan.intent == "budget_status":
        ref = reference_date or eff_end or eff_start or date.today()
        month_start, month_end = get_month_range(ref.year, ref.month)
        budget_q = db.query(Budget).filter(
            Budget.user_id == user_id,
            Budget.month == ref.month,
            Budget.year == ref.year,
        )
        if plan.category is not None:
            budget_q = budget_q.filter(Budget.category == plan.category)
        budgets = budget_q.order_by(Budget.id.asc()).all()

        budget_items: list[dict[str, Any]] = []
        overruns: list[str] = []
        for b in budgets:
            tx_q = db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(
                Transaction.user_id == user_id,
                Transaction.transaction_type == "expense",
                Transaction.transaction_date >= month_start,
                Transaction.transaction_date <= month_end,
            )
            if b.category is not None:
                tx_q = tx_q.filter(Transaction.category == b.category)
            spent = to_decimal(tx_q.scalar())
            remaining = (b.amount - spent).quantize(Decimal("0.01"))
            is_overrun = spent > b.amount
            if is_overrun:
                overruns.append(b.category or "Overall")
            budget_items.append(
                {
                    "category": b.category or "Overall",
                    "limit": str(b.amount),
                    "spent": str(spent),
                    "remaining": str(remaining),
                    "is_overrun": is_overrun,
                }
            )

        return {
            "filters_applied": filters_applied,
            "data": {
                "month": f"{ref.year:04d}-{ref.month:02d}",
                "budget_count": len(budget_items),
                "overrun_categories": overruns,
                "budgets": budget_items,
            },
        }

    if plan.intent == "category_breakdown":
        cat_filters = [*base_filters, Transaction.transaction_type == (plan.transaction_type or "expense")]
        rows = (
            db.query(
                Transaction.category,
                func.sum(Transaction.amount).label("amount"),
                func.count(Transaction.id).label("tx_count"),
            )
            .filter(*cat_filters)
            .group_by(Transaction.category)
            .order_by(func.sum(Transaction.amount).desc())
            .all()
        )
        total = sum((to_decimal(r.amount) for r in rows), Decimal("0.00")).quantize(Decimal("0.01"))
        breakdown = [
            {
                "category": r.category,
                "amount": str(to_decimal(r.amount)),
                "percentage": round(float((to_decimal(r.amount) / total) * 100), 2) if total > 0 else 0.0,
                "transaction_count": r.tx_count,
            }
            for r in rows
        ]
        return {
            "filters_applied": filters_applied,
            "data": {
                "total": str(total),
                "categories": breakdown,
            },
        }

    if plan.intent == "top_transactions":
        tx_filters = [*base_filters, Transaction.transaction_type == (plan.transaction_type or "expense")]
        tx_rows = (
            db.query(Transaction)
            .filter(*tx_filters)
            .order_by(Transaction.amount.desc(), Transaction.transaction_date.desc(), Transaction.id.desc())
            .limit(5)
            .all()
        )
        total_matching = db.query(func.count(Transaction.id)).filter(*tx_filters).scalar() or 0
        total_sum = to_decimal(
            db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(*tx_filters).scalar()
        )
        items = [
            {
                "id": tx.id,
                "amount": str(tx.amount),
                "description": sanitize_untrusted_text(tx.description, max_length=120),
                "category": tx.category,
                "transaction_date": tx.transaction_date.isoformat(),
            }
            for tx in tx_rows
        ]
        return {
            "filters_applied": filters_applied,
            "data": {
                "total_matching_count": total_matching,
                "total_amount": str(total_sum),
                "transactions": items,
            },
        }

    if plan.intent == "list_transactions":
        tx_filters = list(base_filters)
        if plan.transaction_type is not None:
            tx_filters.append(Transaction.transaction_type == plan.transaction_type)

        tx_rows = (
            db.query(Transaction)
            .filter(*tx_filters)
            .order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
            .limit(10)
            .all()
        )
        total_matching = db.query(func.count(Transaction.id)).filter(*tx_filters).scalar() or 0
        total_sum = to_decimal(
            db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(*tx_filters).scalar()
        )
        items = [
            {
                "id": tx.id,
                "amount": str(tx.amount),
                "description": sanitize_untrusted_text(tx.description, max_length=120),
                "merchant": sanitize_untrusted_text(tx.merchant, max_length=80) if tx.merchant else None,
                "category": tx.category,
                "payment_method": tx.payment_method,
                "transaction_type": tx.transaction_type,
                "transaction_date": tx.transaction_date.isoformat(),
            }
            for tx in tx_rows
        ]
        return {
            "filters_applied": filters_applied,
            "data": {
                "total_matching_count": total_matching,
                "total_amount": str(total_sum),
                "transactions": items,
            },
        }

    # Default intent: "summary"
    income = to_decimal(
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(*base_filters, Transaction.transaction_type == "income")
        .scalar()
    )
    expenses = to_decimal(
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(*base_filters, Transaction.transaction_type == "expense")
        .scalar()
    )
    tx_count = db.query(func.count(Transaction.id)).filter(*base_filters).scalar() or 0
    if plan.transaction_type == "income":
        expenses = Decimal("0.00")
    elif plan.transaction_type == "expense":
        income = Decimal("0.00")

    return {
        "filters_applied": filters_applied,
        "data": {
            "total_income": str(income),
            "total_expenses": str(expenses),
            "net_balance": str((income - expenses).quantize(Decimal("0.01"))),
            "transaction_count": tx_count,
        },
    }
