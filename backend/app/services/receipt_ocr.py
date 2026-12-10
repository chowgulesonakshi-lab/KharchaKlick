import hashlib
import io
import os
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from PIL import Image, ImageEnhance, ImageFilter, ImageOps, UnidentifiedImageError
import pytesseract
from pytesseract import TesseractNotFoundError

from app.schemas.ai import CategorySuggestionRequest
from app.services.ai.service import AIService

MAX_RECEIPT_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


class ReceiptImageError(ValueError):
    pass


class ReceiptOCRError(RuntimeError):
    pass


def validate_receipt_image(content: bytes) -> tuple[Image.Image, str]:
    if not content:
        raise ReceiptImageError("The uploaded image is empty.")
    if len(content) > MAX_RECEIPT_BYTES:
        raise ReceiptImageError("Receipt images must be 5 MB or smaller.")

    try:
        image = Image.open(io.BytesIO(content))
        image_format = (image.format or "").upper()
        if image_format not in ALLOWED_FORMATS:
            raise ReceiptImageError("Only JPG, PNG, and WEBP receipt images are supported.")
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise ReceiptImageError("The image dimensions are too large to process safely.")
        image.verify()
        image = Image.open(io.BytesIO(content)).convert("RGB")
        return image, image_format
    except ReceiptImageError:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ReceiptImageError("The uploaded file is not a valid supported image.") from exc


def _parse_amount(text: str) -> Decimal | None:
    cleaned = text.replace(",", "").strip()
    try:
        value = Decimal(cleaned)
        return value if value >= 0 else None
    except InvalidOperation:
        return None


def _amount_from_line(line: str) -> Decimal | None:
    matches = re.findall(r"(?<!\d)(\d[\d,]*(?:\.\d{1,2})?)(?!\d)", line)
    for candidate in reversed(matches):
        value = _parse_amount(candidate)
        if value is not None:
            return value
    return None


def _parse_receipt_date(text: str) -> date | None:
    patterns = (
        r"\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b",
        r"\b(\d{4}-\d{1,2}-\d{1,2})\b",
        r"\b(\d{1,2}[/-][A-Za-z]{3,9}[/-]\d{2,4})\b",
        r"\b(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4})\b",
    )
    formats = (
        "%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y", "%d-%m-%y",
        "%Y-%m-%d", "%d/%b/%Y", "%d-%b-%Y", "%d/%B/%Y",
        "%d-%B-%Y", "%d/%b/%y", "%d-%b-%y", "%d %b %Y",
        "%d %B %Y", "%d %b %y", "%d %B %y",
    )
    for pattern in patterns:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            raw = re.sub(r"\s+", " ", match.group(1))
            for fmt in formats:
                try:
                    return datetime.strptime(raw, fmt).date()
                except ValueError:
                    continue
    return None


def _label_value(lines: list[str], labels: tuple[str, ...]) -> str | None:
    label_pattern = re.compile(
        r"^\s*(?:" + "|".join(labels) + r")\s*[:#-]?\s*(.*?)\s*$",
        re.IGNORECASE,
    )
    for index, line in enumerate(lines):
        match = label_pattern.match(line)
        if not match:
            continue
        value = match.group(1).strip(" :#-")
        if value:
            return value[:180]
        if index + 1 < len(lines):
            next_value = lines[index + 1].strip()
            if next_value and not re.search(r"^(?:date|time|amount|total|gst|tax)\b", next_value, re.I):
                return next_value[:180]
    return None


def _line_amount(lines: list[str], index: int, label_pattern: re.Pattern) -> Decimal | None:
    line = lines[index]
    match = label_pattern.search(line)
    if not match:
        return None
    remainder = line[match.end():].strip(" :#=-")
    amount = _amount_from_line(remainder) if remainder else None
    if amount is not None:
        return amount
    if index + 1 < len(lines):
        next_line = lines[index + 1]
        if not re.search(r"\b(?:date|invoice|gstin|phone|mobile|subtotal|tax|cgst|sgst|igst)\b", next_line, re.I):
            return _amount_from_line(next_line)
    return None


def parse_receipt_text(text: str) -> dict[str, Any]:
    lines = [re.sub(r"\s+", " ", line).strip(" |\\t") for line in text.splitlines()]
    lines = [line for line in lines if line]

    heading_pattern = re.compile(
        r"^(?:gst\s+)?(?:tax\s+)?(?:invoice|bill|receipt|cash\s+memo|original|duplicate|customer\s+copy|merchant\s+copy|payment\s+receipt)\b",
        re.I,
    )
    merchant = None
    merchant_candidates = []
    for line in lines[:20]:
        candidate = re.sub(
            r"^(?:payment\s+receipt|receipt|tax\s+invoice|gst\s+invoice|invoice)\s*[:#-]?\s*",
            "",
            line,
            flags=re.I,
        ).strip(" :-")
        if not candidate or heading_pattern.match(candidate):
            continue
        if re.fullmatch(r"(?:gst|cgst|sgst|igst|tax)\s*\d+(?:\.\d+)?\s*%", candidate, re.I):
            continue
        if re.search(r"\b(?:date|time|transaction|account|amount|received|paid|towards|tel|www\.|gstin|invoice\s*(?:no|number))\b", candidate, re.I):
            continue
        if re.search(r"\b\d{1,2}[/-][A-Za-z]{3,9}[/-]\d{2,4}\b", candidate, re.I):
            continue
        if re.search(r"\d{5,}", candidate):
            continue
        if len(candidate) < 3 or re.fullmatch(r"[\W\d_]+", candidate):
            continue
        merchant_candidates.append(candidate[:120])

    company_suffix = re.compile(r"\b(?:pvt\.?\s*ltd\.?|private\s+limited|limited|llp|inc\.?)\b", re.I)
    merchant = next((item for item in merchant_candidates if company_suffix.search(item)), None)
    if merchant is None and merchant_candidates:
        food_business = next((item for item in merchant_candidates if re.search(r"dhaba|restaur|hotel|cafe|diner", item, re.I)), None)
        merchant = food_business or merchant_candidates[0]

    total_label = re.compile(
        r"\b(?:grand\s*total|total\s*(?:payable|amount|value)?|net\s*(?:payable|amount)|amount\s*(?:payable|due|paid|received)?|balance(?:\s*due)?|invoice\s*value|payable\s*amount)\b",
        re.I,
    )
    total_amount = None
    for index in range(len(lines) - 1, -1, -1):
        if re.search(r"\b(?:sub\s*total|tax\s*total|total\s*(?:tax|discount|items?|qty|quantity)|account\s*(?:number|no))\b", lines[index], re.I):
            continue
        candidate = _line_amount(lines, index, total_label)
        if candidate is not None and candidate > 0:
            total_amount = candidate
            break

    subtotal_label = re.compile(r"\bsub\s*total\b", re.I)
    tax_label = re.compile(r"\b(?:cgst|sgst|igst|gst|tax)\b", re.I)
    subtotal = None
    tax_amount = None
    for index, line in enumerate(lines):
        if subtotal is None:
            subtotal = _line_amount(lines, index, subtotal_label)
        if re.match(r"^\s*(?:cgst|sgst|igst|gst|tax)\b", line, re.I) and not re.search(r"\b(?:gstin|tax\s+invoice|gst\s+invoice)\b", line, re.I):
            tax_line = re.sub(r"\b\d+(?:\.\d+)?\s*%", "", line)
            amount = _amount_from_line(tax_line[tax_label.search(tax_line).end():]) if tax_label.search(tax_line) else None
            if amount is None and index + 1 < len(lines) and tax_label.search(tax_line):
                next_line = lines[index + 1]
                next_line_without_rate = re.sub(r"\d+(?:\.\d+)?\s*%", "", next_line)
                if not re.search(r"\b(?:date|time|invoice|gstin|gst|cgst|sgst|igst|tax|phone|mobile|subtotal|total)\b", next_line_without_rate, re.I):
                    amount = _amount_from_line(next_line_without_rate)
                if amount is None and re.search(r"\d+(?:\.\d+)?\s*%", next_line) and index + 2 < len(lines):
                    amount = _amount_from_line(lines[index + 2])
            if amount is not None:
                tax_amount = (tax_amount or Decimal("0")) + amount

    payment_method = "Other"
    payment_patterns = (
        (r"\bupi\b|gpay|google pay|phonepe|paytm", "UPI"),
        (r"\bcash\b", "Cash"),
        (r"\bcheque\b|\bcheck\b", "Cheque"),
        (r"\bcredit\s*card\b", "Credit Card"),
        (r"\bcredit\b", "Credit"),
        (r"\bdebit\s*card\b", "Debit Card"),
        (r"\bcard\b|visa|mastercard|rupay", "Card"),
        (r"net\s*banking|\bneft\b|\bimps\b|\brtgs\b|bank\s*transfer", "Net Banking"),
        (r"wallet", "Wallet"),
    )
    for pattern, method in payment_patterns:
        if re.search(pattern, text, re.I):
            payment_method = method
            break

    description = _label_value(lines, (r"towards", r"purpose", r"payment\s+for", r"description"))
    payer = _label_value(lines, (r"received\s+with\s+thanks\s+from", r"received\s+from", r"customer\s+name", r"payer"))
    transaction_number = _label_value(lines, (r"payment\s+transaction\s*(?:no\.?|number)", r"transaction\s*(?:id|no\.?|number)", r"reference\s*(?:no\.?|number)", r"invoice\s*(?:no\.?|number)"))

    return {
        "merchant": merchant,
        "receipt_date": _parse_receipt_date(text),
        "total_amount": total_amount,
        "subtotal": subtotal,
        "tax_amount": tax_amount,
        "currency": "INR",
        "payment_method": payment_method,
        "description": description,
        "payer": payer,
        "transaction_number": transaction_number,
        "items": [],
    }

def _prepare_ocr_images(image: Image.Image) -> list[Image.Image]:
    grayscale = ImageOps.grayscale(image)
    if max(grayscale.size) < 1800:
        scale = min(3.0, 1800 / max(grayscale.size))
        grayscale = grayscale.resize(
            (int(grayscale.width * scale), int(grayscale.height * scale)),
            Image.Resampling.LANCZOS,
        )
    enhanced = ImageEnhance.Contrast(grayscale).enhance(1.7)
    enhanced = ImageEnhance.Sharpness(enhanced).enhance(1.5)
    thresholded = enhanced.point(lambda pixel: 255 if pixel > 175 else 0)
    return [enhanced, thresholded, enhanced.filter(ImageFilter.UnsharpMask(radius=1.5, percent=140, threshold=3))]


def extract_receipt_fields(image: Image.Image) -> dict[str, Any]:
    configured_command = os.getenv("TESSERACT_CMD", "").strip()
    if configured_command:
        pytesseract.pytesseract.tesseract_cmd = configured_command
    try:
        candidates = []
        for prepared in _prepare_ocr_images(image):
            for page_segmentation in (6, 4, 11):
                data = pytesseract.image_to_data(
                    prepared,
                    config=f"--oem 3 --psm {page_segmentation}",
                    output_type=pytesseract.Output.DICT,
                )
                line_words: dict[tuple[int, int, int], list[str]] = {}
                confidences = []
                for index, raw_word in enumerate(data["text"]):
                    word = raw_word.strip()
                    if not word:
                        continue
                    key = (
                        data["block_num"][index],
                        data["par_num"][index],
                        data["line_num"][index],
                    )
                    line_words.setdefault(key, []).append(word)
                    raw_confidence = str(data["conf"][index]).strip()
                    if raw_confidence not in ("-1", ""):
                        confidences.append(float(raw_confidence))
                recognized = "\n".join(" ".join(words) for words in line_words.values())
                if recognized:
                    confidence = sum(confidences) / len(confidences) if confidences else 0
                    candidates.append((confidence, recognized))
        text = max(candidates, key=lambda candidate: (candidate[0], len(candidate[1])))[1] if candidates else ""
    except TesseractNotFoundError as exc:
        raise ReceiptOCRError(
            "Local OCR is unavailable. Install Tesseract OCR and configure TESSERACT_CMD if needed."
        ) from exc
    except Exception as exc:
        raise ReceiptOCRError("The receipt could not be read. Try a clearer image.") from exc
    if not text.strip():
        raise ReceiptOCRError("No readable text was found. Try a clearer, well-lit receipt image.")
    parsed = parse_receipt_text(text)
    if os.getenv("RECEIPT_OCR_DEBUG", "").strip().lower() in {"1", "true", "yes"}:
        parsed["ocr_debug_text"] = text[:12000]
    return parsed


def scan_receipt_image(content: bytes) -> tuple[str, dict[str, Any]]:
    image, _ = validate_receipt_image(content)
    image_hash = hashlib.sha256(content).hexdigest()
    extracted = extract_receipt_fields(image)

    merchant = extracted.get("merchant")
    amount = extracted.get("total_amount")
    description = f"Receipt at {merchant}" if merchant else "Receipt expense"
    suggestion = AIService().suggest_category(
        CategorySuggestionRequest(
            description=description,
            merchant=merchant,
            amount=amount,
            transaction_type="expense",
        )
    )
    extracted.update({
        "suggested_category": suggestion.suggested_category,
        "category_confidence": suggestion.confidence,
        "category_reasoning": suggestion.reasoning,
    })
    if isinstance(extracted.get("receipt_date"), date):
        extracted["receipt_date"] = extracted["receipt_date"].isoformat()
    for field in ("total_amount", "subtotal", "tax_amount"):
        if extracted.get(field) is not None:
            extracted[field] = str(extracted[field])
    return image_hash, extracted
