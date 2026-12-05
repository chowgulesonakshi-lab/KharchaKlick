from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.receipt_scan import ReceiptScan
from app.models.transaction import Transaction
from app.models.user import User
from app.schemas.receipt import (
    ReceiptConfirmRequest,
    ReceiptConfirmResponse,
    ReceiptExtractedData,
    ReceiptScanResponse,
)
from app.services.receipt_ocr import (
    MAX_RECEIPT_BYTES,
    ReceiptImageError,
    ReceiptOCRError,
    scan_receipt_image,
)

router = APIRouter(prefix="/receipts", tags=["Receipt OCR"])
SCAN_TTL_MINUTES = 20


@router.post("/scan", response_model=ReceiptScanResponse)
async def scan_receipt(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Extract receipt fields without retaining the uploaded image or creating a transaction."""
    content = await file.read(MAX_RECEIPT_BYTES + 1)
    await file.close()
    try:
        image_hash, extracted = scan_receipt_image(content)
    except ReceiptImageError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except ReceiptOCRError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db.query(ReceiptScan).filter(ReceiptScan.user_id == current_user.id, ReceiptScan.status == "pending", ReceiptScan.expires_at <= now).delete(synchronize_session=False)
    existing = (
        db.query(ReceiptScan)
        .filter(
            ReceiptScan.user_id == current_user.id,
            ReceiptScan.image_hash == image_hash,
        )
        .first()
    )
    if existing is not None:
        if existing.status == "confirmed":
            return ReceiptScanResponse(
                duplicate_detected=True,
                already_confirmed=True,
                existing_transaction_id=existing.transaction_id,
                message="This receipt has already been used to create a transaction.",
            )
        if existing.expires_at > now:
            return ReceiptScanResponse(
                scan_id=existing.id,
                duplicate_detected=True,
                message="This receipt is already awaiting review.",
                extracted=ReceiptExtractedData.model_validate(existing.extracted_data),
            )
        existing.extracted_data = extracted
        existing.expires_at = now + timedelta(minutes=SCAN_TTL_MINUTES)
        db.commit()
        db.refresh(existing)
        return ReceiptScanResponse(
            scan_id=existing.id,
            message="Receipt scanned. Review the extracted details before saving.",
            extracted=ReceiptExtractedData.model_validate(extracted),
        )

    scan = ReceiptScan(
        user_id=current_user.id,
        image_hash=image_hash,
        extracted_data=extracted,
        status="pending",
        expires_at=now + timedelta(minutes=SCAN_TTL_MINUTES),
    )
    db.add(scan)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        duplicate = (
            db.query(ReceiptScan)
            .filter(
                ReceiptScan.user_id == current_user.id,
                ReceiptScan.image_hash == image_hash,
            )
            .first()
        )
        if duplicate is None:
            raise HTTPException(status_code=409, detail="Receipt scan conflicted with another request.")
        return ReceiptScanResponse(
            scan_id=duplicate.id if duplicate.status == "pending" else None,
            duplicate_detected=True,
            already_confirmed=duplicate.status == "confirmed",
            existing_transaction_id=duplicate.transaction_id,
            message="This receipt has already been scanned.",
            extracted=(
                ReceiptExtractedData.model_validate(duplicate.extracted_data)
                if duplicate.status == "pending" else None
            ),
        )
    db.refresh(scan)
    return ReceiptScanResponse(
        scan_id=scan.id,
        message="Receipt scanned. Review the extracted details before saving.",
        extracted=ReceiptExtractedData.model_validate(extracted),
    )


@router.post("/confirm", response_model=ReceiptConfirmResponse, status_code=status.HTTP_201_CREATED)
def confirm_receipt(
    payload: ReceiptConfirmRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create an expense only after the authenticated user confirms the reviewed fields."""
    scan = (
        db.query(ReceiptScan)
        .filter(
            ReceiptScan.id == payload.scan_id,
            ReceiptScan.user_id == current_user.id,
        )
        .with_for_update()
        .first()
    )
    if scan is None:
        raise HTTPException(status_code=404, detail="Receipt scan not found.")
    if scan.status == "confirmed":
        transaction = (
            db.query(Transaction)
            .filter(
                Transaction.id == scan.transaction_id,
                Transaction.user_id == current_user.id,
            )
            .first()
        )
        if transaction is None:
            raise HTTPException(status_code=409, detail="The transaction created from this receipt no longer exists.")
        return ReceiptConfirmResponse(transaction=transaction, already_confirmed=True)
    if scan.expires_at <= datetime.now(timezone.utc).replace(tzinfo=None):
        raise HTTPException(status_code=410, detail="This receipt review has expired. Please upload it again.")
    if payload.transaction.transaction_type != "expense":
        raise HTTPException(status_code=422, detail="A receipt can only be saved as an expense.")
    if payload.transaction.amount <= Decimal("0"):
        raise HTTPException(status_code=422, detail="The expense amount must be greater than zero.")

    transaction = Transaction(
        **payload.transaction.model_dump(),
        user_id=current_user.id,
    )
    db.add(transaction)
    db.flush()
    scan.status = "confirmed"
    scan.transaction_id = transaction.id
    scan.extracted_data = {}
    db.commit()
    db.refresh(transaction)
    return ReceiptConfirmResponse(transaction=transaction)
