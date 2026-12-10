from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.transaction import TransactionCreate, TransactionResponse


class ReceiptItem(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    quantity: Decimal | None = Field(default=None, gt=0)
    unit_price: Decimal | None = Field(default=None, ge=0)
    total: Decimal | None = Field(default=None, ge=0)


class ReceiptExtractedData(BaseModel):
    merchant: str | None = Field(default=None, max_length=120)
    receipt_date: date | None = None
    total_amount: Decimal | None = Field(default=None, gt=0)
    subtotal: Decimal | None = Field(default=None, ge=0)
    tax_amount: Decimal | None = Field(default=None, ge=0)
    currency: str = "INR"
    payment_method: str = "Other"
    description: str | None = Field(default=None, max_length=180)
    payer: str | None = Field(default=None, max_length=180)
    transaction_number: str | None = Field(default=None, max_length=80)
    items: list[ReceiptItem] = Field(default_factory=list)
    suggested_category: str = "Other"
    category_confidence: float = Field(default=0.4, ge=0, le=1)
    category_reasoning: str = ""
    ocr_debug_text: str | None = None


class ReceiptScanResponse(BaseModel):
    scan_id: int | None = None
    duplicate_detected: bool = False
    already_confirmed: bool = False
    existing_transaction_id: int | None = None
    message: str
    extracted: ReceiptExtractedData | None = None


class ReceiptConfirmRequest(BaseModel):
    scan_id: int = Field(gt=0)
    transaction: TransactionCreate


class ReceiptConfirmResponse(BaseModel):
    transaction: TransactionResponse
    already_confirmed: bool = False


class ReceiptScanRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    created_at: datetime
    expires_at: datetime
