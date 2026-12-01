from datetime import date
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.transaction import Category, PaymentMethod, TransactionType


class AIHealthResponse(BaseModel):
    status: Literal["available", "unavailable", "disabled"]
    ai_enabled: bool
    model: str
    model_available: bool
    base_url: str
    message: str


class CategorySuggestionRequest(BaseModel):
    description: str = Field(min_length=1, max_length=255)
    merchant: str | None = Field(default=None, max_length=120)
    amount: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    transaction_type: TransactionType = "expense"

    @field_validator("description")
    @classmethod
    def description_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Description cannot be blank")
        return stripped


class CategorySuggestionLLMOutput(BaseModel):
    suggested_category: Category
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str = Field(min_length=1, max_length=300)


class CategorySuggestionResponse(BaseModel):
    suggested_category: Category
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str
    source: Literal["ai", "fallback"]
    model: str | None = None


class SpendingExplanationRequest(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    period: Literal["daily", "weekly", "monthly", "all"] | None = "monthly"
    reference_date: date | None = None

    @model_validator(mode="after")
    def validate_dates(self) -> "SpendingExplanationRequest":
        if self.start_date is not None and self.end_date is not None and self.start_date > self.end_date:
            raise ValueError("start_date cannot be after end_date")
        return self


class SpendingExplanationLLMOutput(BaseModel):
    summary: str = Field(min_length=1, max_length=600)
    key_observations: list[str] = Field(default_factory=list, max_length=5)
    actionable_tips: list[str] = Field(default_factory=list, max_length=4)


class DeterministicSpendingMetrics(BaseModel):
    total_income: Decimal
    total_expenses: Decimal
    net_balance: Decimal
    transaction_count: int
    top_category: str | None = None
    top_category_amount: Decimal = Decimal("0.00")
    budget_overruns: list[str] = Field(default_factory=list)


class SpendingExplanationResponse(BaseModel):
    period: str
    start_date: date | None = None
    end_date: date | None = None
    metrics: DeterministicSpendingMetrics
    summary: str
    key_observations: list[str]
    actionable_tips: list[str]
    source: Literal["ai", "fallback"]
    model: str | None = None


class NaturalLanguageQueryRequest(BaseModel):
    query: str = Field(min_length=2, max_length=300)
    reference_date: date | None = None
    screen_context: str | None = Field(default=None, max_length=600)

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Query must contain at least 2 non-whitespace characters")
        return stripped


class NaturalLanguageQueryPlan(BaseModel):
    intent: Literal["summary", "category_breakdown", "list_transactions", "budget_status", "period_comparison", "top_transactions"]
    category: Category | None = None
    payment_method: PaymentMethod | None = None
    transaction_type: TransactionType | None = None
    start_date: date | None = None
    end_date: date | None = None
    period: Literal["daily", "weekly", "monthly", "all"] | None = None

    @model_validator(mode="after")
    def validate_plan_dates(self) -> "NaturalLanguageQueryPlan":
        if self.start_date is not None and self.end_date is not None and self.start_date > self.end_date:
            raise ValueError("start_date cannot be after end_date")
        return self


class NaturalLanguageQueryResponse(BaseModel):
    query: str
    intent: str
    filters_applied: dict[str, Any]
    answer: str
    data: dict[str, Any]
    source: Literal["ai", "fallback"]
    model: str | None = None
