import hashlib
from datetime import datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_user
from app.core.database import Base, get_db
from app.main import app
from app.models.receipt_scan import ReceiptScan
from app.models.transaction import Transaction
from app.models.user import User

test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture()
def receipt_client(monkeypatch):
    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()
    user = User(name="Receipt User", email="receipt@example.com", hashed_password="hashed")
    db.add(user)
    db.commit()
    db.refresh(user)
    db.close()
    active_user_id = {"value": user.id}

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    def override_get_current_user():
        session = TestingSessionLocal()
        try:
            return session.get(User, active_user_id["value"])
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user
    app.router.on_startup.clear()
    with TestClient(app) as client:
        yield client, active_user_id
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


def mocked_scan(content):
    return hashlib.sha256(content).hexdigest(), {
        "merchant": "STAR CAFE",
        "receipt_date": "2026-12-05",
        "total_amount": "105.00",
        "subtotal": "100.00",
        "tax_amount": "5.00",
        "currency": "INR",
        "payment_method": "UPI",
        "items": [],
        "suggested_category": "Food",
        "category_confidence": 0.65,
        "category_reasoning": "Matched cafe merchant keywords.",
    }


def receipt_payload(scan_id):
    return {
        "scan_id": scan_id,
        "transaction": {
            "amount": "105.00",
            "description": "Purchase at STAR CAFE",
            "merchant": "STAR CAFE",
            "category": "Food",
            "payment_method": "UPI",
            "transaction_type": "expense",
            "transaction_date": "2026-12-05T12:00:00",
        },
    }


def test_receipt_scan_extracts_fields_without_creating_transaction(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, _ = receipt_client
    response = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")})

    assert response.status_code == 200
    result = response.json()
    assert result["extracted"]["merchant"] == "STAR CAFE"
    assert result["extracted"]["total_amount"] == "105.00"
    assert result["extracted"]["tax_amount"] == "5.00"
    assert result["extracted"]["suggested_category"] == "Food"

    db = TestingSessionLocal()
    assert db.query(Transaction).count() == 0
    assert db.query(ReceiptScan).count() == 1
    db.close()


def test_receipt_requires_authentication():
    with TestClient(app) as client:
        response = client.post("/receipts/scan", files={"file": ("receipt.png", b"x", "image/png")})
    assert response.status_code == 401


def test_receipt_scan_rejects_invalid_image(receipt_client):
    client, _ = receipt_client
    response = client.post("/receipts/scan", files={"file": ("receipt.png", b"not an image", "image/png")})
    assert response.status_code == 422


def test_receipt_confirmation_creates_expense_once(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, _ = receipt_client
    scanned = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")}).json()
    scan_id = scanned["scan_id"]

    db = TestingSessionLocal()
    assert db.query(Transaction).count() == 0
    db.close()

    confirmed = client.post("/receipts/confirm", json=receipt_payload(scan_id))
    assert confirmed.status_code == 201
    assert confirmed.json()["transaction"]["amount"] == "105.00"
    assert confirmed.json()["already_confirmed"] is False

    repeated = client.post("/receipts/confirm", json=receipt_payload(scan_id))
    assert repeated.status_code == 201
    assert repeated.json()["already_confirmed"] is True

    db = TestingSessionLocal()
    assert db.query(Transaction).count() == 1
    db.close()


def test_receipt_scan_detects_duplicate_image(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, _ = receipt_client
    first = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")})
    second = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")})

    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["duplicate_detected"] is True
    assert second.json()["scan_id"] == first.json()["scan_id"]


def test_receipt_scan_is_user_scoped(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, active_user_id = receipt_client
    scanned = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")}).json()

    db = TestingSessionLocal()
    other_user = User(name="Other User", email="other-receipt@example.com", hashed_password="hashed")
    db.add(other_user)
    db.commit()
    db.refresh(other_user)
    active_user_id["value"] = other_user.id
    db.close()

    response = client.post("/receipts/confirm", json=receipt_payload(scanned["scan_id"]))
    assert response.status_code == 404


def test_receipt_confirm_rejects_income(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, _ = receipt_client
    scanned = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")}).json()
    payload = receipt_payload(scanned["scan_id"])
    payload["transaction"]["transaction_type"] = "income"

    response = client.post("/receipts/confirm", json=payload)
    assert response.status_code == 422

    db = TestingSessionLocal()
    assert db.query(Transaction).count() == 0
    db.close()


def test_receipt_confirmation_expires(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, _ = receipt_client
    scanned = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")}).json()

    db = TestingSessionLocal()
    record = db.query(ReceiptScan).filter(ReceiptScan.id == scanned["scan_id"]).first()
    record.expires_at = datetime.utcnow() - timedelta(minutes=1)
    db.commit()
    db.close()

    response = client.post("/receipts/confirm", json=receipt_payload(scanned["scan_id"]))
    assert response.status_code == 410


def test_parse_indian_receipt_totals_and_payment():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "STAR CAFE\nDate: 05/12/2026\nSubtotal Rs. 100.00\n"
        "CGST Rs. 2.50\nSGST Rs. 2.50\nGrand Total Rs. 105.00\nPaid via UPI"
    )
    assert parsed["merchant"] == "STAR CAFE"
    assert parsed["receipt_date"].isoformat() == "2026-12-05"
    assert parsed["subtotal"] == Decimal("100.00")
    assert parsed["tax_amount"] == Decimal("5.00")
    assert parsed["total_amount"] == Decimal("105.00")
    assert parsed["payment_method"] == "UPI"


def test_confirmed_receipt_is_detected_when_uploaded_again(receipt_client, monkeypatch):
    from app.api.routes import receipts

    monkeypatch.setattr(receipts, "scan_receipt_image", mocked_scan)
    client, _ = receipt_client
    scanned = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")}).json()
    client.post("/receipts/confirm", json=receipt_payload(scanned["scan_id"]))

    duplicate = client.post("/receipts/scan", files={"file": ("receipt.png", b"image bytes", "image/png")})
    assert duplicate.status_code == 200
    assert duplicate.json()["duplicate_detected"] is True
    assert duplicate.json()["already_confirmed"] is True
    assert duplicate.json()["existing_transaction_id"] is not None


def test_ocr_parser_does_not_treat_total_item_count_as_amount():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text("CORNER STORE\nTotal Items: 3\nSubtotal 50.00")
    assert parsed["total_amount"] is None


def test_parse_act_corp_payment_receipt_fields():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "PAYMENT RECEIPT\n"
        "ACT Corp\n"
        "#8-2-610/A,Road\n"
        "Banjara Hills, Hyderabad-500034\n"
        "Payment Transaction No: 10116651620\n"
        "Payment Date: 15/NOV/2016\n"
        "Received with thanks from: NEST AWAY TECHNOLOGIES PRIVATE LIMITED\n"
        "Account Number: 101011395114\n"
        "Amount: Rs.748\n"
        "Paid through: Cheque\n"
        "Towards: Package Subscription Charges\n"
    )

    assert parsed["merchant"] == "ACT Corp"
    assert parsed["receipt_date"].isoformat() == "2016-11-15"
    assert parsed["total_amount"] == Decimal("748")
    assert parsed["payment_method"] == "Cheque"
    assert parsed["description"] == "Package Subscription Charges"
    assert parsed["payer"] == "NEST AWAY TECHNOLOGIES PRIVATE LIMITED"
    assert parsed["transaction_number"] == "10116651620"


def test_parse_gst_invoice_with_heading_company_name_and_multiline_total():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "GST INVOICE\n"
        "SOFTWORLD (INDIA) PVT. LTD.\n"
        "Invoice No: SW-2021-0042\n"
        "Date: 23/06/2021\n"
        "Subtotal\n"
        "7,275.00\n"
        "CGST 9% 654.82\n"
        "SGST 9% 654.83\n"
        "Grand Total\n"
        "8,584.65\n"
        "Paid via UPI\n"
    )

    assert parsed["merchant"] == "SOFTWORLD (INDIA) PVT. LTD."
    assert parsed["receipt_date"].isoformat() == "2021-06-23"
    assert parsed["subtotal"] == Decimal("7275.00")
    assert parsed["tax_amount"] == Decimal("1309.65")
    assert parsed["total_amount"] == Decimal("8584.65")
    assert parsed["payment_method"] == "UPI"
    assert parsed["description"] is None


def test_parse_dhaba_receipt_with_tax_rates_on_separate_lines():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "REq\n"
        "EEPAK PUNIABE\n"
        "PHABA\n"
        "Yising Restaure\n"
        "Date: 02/06/23 21:40\n"
        "Subtotal\n"
        "990.00\n"
        "CGST\n"
        "7.5%\n"
        "24.75\n"
        "SGST\n"
        "2.5%\n"
        "24.75\n"
        "Round off\n"
        "+0.50\n"
        "Grand Total\n"
        "1040.00"
    )

    assert parsed["receipt_date"].isoformat() == "2023-06-02"
    assert parsed["subtotal"] == Decimal("990.00")
    assert parsed["tax_amount"] == Decimal("49.50")
    assert parsed["total_amount"] == Decimal("1040.00")
    assert parsed["merchant"] == "Yising Restaure"


def test_parser_does_not_use_invoice_heading_as_merchant_or_tax_rate_as_tax():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "TAX INVOICE\n"
        "GST 18%\n"
        "Date: 08/12/2026\n"
        "Invoice Number: 12345678\n"
    )

    assert parsed["merchant"] is None
    assert parsed["tax_amount"] is None
    assert parsed["total_amount"] is None


def test_parse_shreyansh_infra_tax_invoice_with_standalone_total_and_credit():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "SHREYANSH INFRA\n"
        "Tax Invoice\n"
        "Invoice No.: 398\n"
        "Date: 16-11-2024\n"
        "Sub Total\n"
        "2,542.00\n"
        "SGST@9.0%\n"
        "228.78\n"
        "CGST@9.0%\n"
        "228.78\n"
        "Total\n"
        "2,999.56\n"
        "Payment Mode\n"
        "Credit"
    )

    assert parsed["merchant"] == "SHREYANSH INFRA"
    assert parsed["receipt_date"].isoformat() == "2024-11-16"
    assert parsed["subtotal"] == Decimal("2542.00")
    assert parsed["tax_amount"] == Decimal("457.56")
    assert parsed["total_amount"] == Decimal("2999.56")
    assert parsed["payment_method"] == "Credit"
    assert parsed["transaction_number"] == "398"


def test_parse_invoice_balance_total_and_tax_amounts_with_rates():
    from app.services.receipt_ocr import parse_receipt_text

    parsed = parse_receipt_text(
        "SHREYANSH INFRA\n"
        "Invoice No.: 398\n"
        "Date: 16-11-2024\n"
        "Sub Total\n"
        "2,542.00\n"
        "SGST@9.0%\n"
        "228.78\n"
        "CGST@9.0%\n"
        "2% 228.78\n"
        "Balance\n"
        "% 2,999.56\n"
        "Payment Mode\n"
        "Credit"
    )

    assert parsed["subtotal"] == Decimal("2542.00")
    assert parsed["tax_amount"] == Decimal("457.56")
    assert parsed["total_amount"] == Decimal("2999.56")
    assert parsed["payment_method"] == "Credit"
    assert parsed["transaction_number"] == "398"
