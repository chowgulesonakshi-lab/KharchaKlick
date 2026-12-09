from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class SavingsGoalCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    target_amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    target_date: date

    @classmethod
    def validate_name(cls, value: str) -> str:
        return value.strip()


class SavingsGoalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    target_amount: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    target_date: date | None = None


class SavingsContributionCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    note: str | None = Field(default=None, max_length=255)


class SavingsContributionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    goal_id: int
    amount: Decimal
    note: str | None
    contributed_at: datetime


class SavingsGoalResponse(BaseModel):
    id: int
    name: str
    target_amount: Decimal
    target_date: date
    saved_amount: Decimal
    remaining_amount: Decimal
    progress_percentage: float
    status: str
    created_at: datetime
    contributions: list[SavingsContributionResponse] = []
