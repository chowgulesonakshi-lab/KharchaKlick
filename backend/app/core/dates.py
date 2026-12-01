import calendar
from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import HTTPException, status


def to_decimal(val: object) -> Decimal:
    """Safely convert any numeric or scalar value to a 2-decimal-place Decimal."""
    if val is None:
        return Decimal("0.00")
    if isinstance(val, Decimal):
        return val.quantize(Decimal("0.01"))
    return Decimal(str(val)).quantize(Decimal("0.01"))


def get_month_range(year: int, month: int) -> tuple[datetime, datetime]:
    """Return inclusive start and end datetime bounds for a given month and year."""
    _, last_day = calendar.monthrange(year, month)
    start_dt = datetime(year, month, 1, 0, 0, 0)
    end_dt = datetime(year, month, last_day, 23, 59, 59, 999999)
    return start_dt, end_dt


def resolve_date_range(
    start_date: date | None = None,
    end_date: date | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    period: str | None = None,
    reference_date: date | None = None,
) -> tuple[date | None, date | None]:
    """Resolve explicit dates and optional period presets (daily/weekly/monthly) with validation."""
    eff_start = start_date or date_from
    eff_end = end_date or date_to

    if period is not None and period != "all":
        ref = reference_date or date.today()
        if period == "daily":
            eff_start = eff_start or ref
            eff_end = eff_end or ref
        elif period == "weekly":
            start_of_week = ref - timedelta(days=ref.weekday())
            end_of_week = start_of_week + timedelta(days=6)
            eff_start = eff_start or start_of_week
            eff_end = eff_end or end_of_week
        elif period == "monthly":
            _, last_day = calendar.monthrange(ref.year, ref.month)
            eff_start = eff_start or date(ref.year, ref.month, 1)
            eff_end = eff_end or date(ref.year, ref.month, last_day)

    if eff_start is not None and eff_end is not None and eff_start > eff_end:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Start date cannot be after end date",
        )

    return eff_start, eff_end
