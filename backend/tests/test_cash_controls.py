import asyncio
from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4


class CashTotalsSession:
    def __init__(self) -> None:
        self.values = iter(
            [
                Decimal("100.00"),
                Decimal("20.00"),
                Decimal("30.00"),
                Decimal("50.00"),
            ]
        )

    async def scalar(self, statement):
        return next(self.values)


def test_daily_cash_ledger_includes_cash_refunds_and_uses_local_day_bounds() -> None:
    from app.cash_controls import cash_closing_preview, local_day_bounds
    from app.models import PointOfSale

    point = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    business_date = date(2026, 12, 2)

    start, end = local_day_bounds(point, business_date)
    assert start == datetime(2026, 12, 1, 23, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 2, 23, tzinfo=timezone.utc)

    preview = asyncio.run(cash_closing_preview(
        CashTotalsSession(),
        point,
        business_date,
    ))

    assert preview.cash_deposits == Decimal("100.00")
    assert preview.cash_payouts == Decimal("50.00")
    assert preview.previous_closing_balance == Decimal("50.00")
    assert preview.currency == "XAF"


def test_liquidity_estimate_requires_recent_activity_and_flags_low_runway() -> None:
    from app.cash_controls import estimate_cash_liquidity

    assert estimate_cash_liquidity(
        Decimal("1000"),
        Decimal("0"),
        Decimal("1400"),
        observed_days=4,
    ) is None

    estimate = estimate_cash_liquidity(
        Decimal("75"),
        Decimal("700"),
        Decimal("1400"),
        observed_days=8,
    )

    assert estimate is not None
    assert estimate.average_daily_net_outflow == Decimal("50")
    assert estimate.estimated_days_remaining == Decimal("1.5")
    assert estimate.recommended_replenishment == Decimal("25.00")
    assert estimate.severity == "watch"


def test_liquidity_estimate_handles_empty_cash_and_non_depleting_flow() -> None:
    from app.cash_controls import estimate_cash_liquidity

    empty_cash = estimate_cash_liquidity(
        Decimal("0"),
        Decimal("0"),
        Decimal("0"),
        observed_days=0,
    )
    assert empty_cash is not None
    assert empty_cash.estimated_days_remaining == Decimal("0")
    assert empty_cash.recommended_replenishment == Decimal("0.00")
    assert empty_cash.severity == "critical"

    assert estimate_cash_liquidity(
        Decimal("500"),
        Decimal("700"),
        Decimal("100"),
        observed_days=8,
    ) is None
