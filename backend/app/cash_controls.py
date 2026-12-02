from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from .models import CashClosing, Operation, PointOfSale
from .operations_schemas import (
    CashClosingActorSummary,
    CashClosingAdjustmentSummary,
    CashClosingPreview,
    CashClosingSummary,
    PointSummary,
)

ZERO = Decimal("0.00")


def local_day_bounds(point: PointOfSale, business_date: date) -> tuple[datetime, datetime]:
    offset = timedelta(hours=1) if point.country_code == "TD" else timedelta(0)
    local_timezone = timezone(offset)
    start = datetime.combine(business_date, time.min, tzinfo=local_timezone)
    end = start + timedelta(days=1)
    return start.astimezone(timezone.utc), end.astimezone(timezone.utc)


async def cash_closing_preview(
    session: AsyncSession,
    point: PointOfSale,
    business_date: date,
) -> CashClosingPreview:
    start, end = local_day_bounds(point, business_date)
    collected_expression = Operation.amount_sent + case(
        (Operation.sender_pays_fee.is_(True), Operation.fee_amount),
        else_=ZERO,
    )
    deposits = await session.scalar(
        select(func.coalesce(func.sum(collected_expression), ZERO)).where(
            Operation.source_point_id == point.id,
            Operation.created_at >= start,
            Operation.created_at < end,
        )
    )
    cash_payouts = await session.scalar(
        select(func.coalesce(func.sum(Operation.amount_to_receive), ZERO)).where(
            Operation.destination_point_id == point.id,
            Operation.status == "paid",
            Operation.payout_method == "cash",
            Operation.paid_at >= start,
            Operation.paid_at < end,
        )
    )
    refunds = await session.scalar(
        select(func.coalesce(func.sum(Operation.refund_amount), ZERO)).where(
            Operation.source_point_id == point.id,
            Operation.status == "cancelled_refunded",
            Operation.refunded_at >= start,
            Operation.refunded_at < end,
        )
    )
    previous_balance = await session.scalar(
        select(CashClosing.counted_balance)
        .where(
            CashClosing.point_id == point.id,
            CashClosing.business_date < business_date,
            CashClosing.currency == ("XOF" if point.country_code == "SN" else "XAF"),
        )
        .order_by(CashClosing.business_date.desc())
        .limit(1)
    )
    currency = "XOF" if point.country_code == "SN" else "XAF"
    return CashClosingPreview(
        point=PointSummary.model_validate(point),
        business_date=business_date,
        currency=currency,
        previous_closing_balance=previous_balance,
        cash_deposits=deposits or ZERO,
        cash_payouts=(cash_payouts or ZERO) + (refunds or ZERO),
    )


def cash_closing_options():
    return (
        selectinload(CashClosing.point),
        selectinload(CashClosing.agent),
        selectinload(CashClosing.adjustments),
    )


def serialize_cash_closing(closing: CashClosing) -> CashClosingSummary:
    return CashClosingSummary(
        id=closing.id,
        point=PointSummary.model_validate(closing.point),
        business_date=closing.business_date,
        currency=closing.currency,
        opening_balance=closing.opening_balance,
        cash_deposits=closing.cash_deposits,
        cash_payouts=closing.cash_payouts,
        adjustment_total=closing.adjustment_total,
        theoretical_balance=closing.theoretical_balance,
        counted_balance=closing.counted_balance,
        variance=closing.variance,
        closed_by=CashClosingActorSummary(
            id=closing.agent.id,
            full_name=closing.agent.full_name,
            phone=closing.agent.phone,
        ),
        closed_at=closing.closed_at,
        adjustments=[
            CashClosingAdjustmentSummary(
                id=adjustment.id,
                direction=adjustment.direction,
                amount=adjustment.amount,
                reason=adjustment.reason,
                created_at=adjustment.created_at,
            )
            for adjustment in closing.adjustments
        ],
    )
