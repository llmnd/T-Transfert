from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal, NamedTuple
from uuid import UUID
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from .models import CashClosing, CashSession, Operation, PointOfSale
from .operations_schemas import (
    CashClosingActorSummary,
    CashClosingAdjustmentSummary,
    CashClosingPreview,
    CashClosingSummary,
    CashSessionAdjustmentSummary,
    CashSessionSummary,
    PointSummary,
)

ZERO = Decimal("0.00")
LIQUIDITY_HISTORY_DAYS = 14
LIQUIDITY_MIN_OBSERVED_DAYS = 5
LIQUIDITY_ALERT_DAYS = Decimal("2")


class CashLiquidityEstimate(NamedTuple):
    average_daily_net_outflow: Decimal
    estimated_days_remaining: Decimal
    recommended_replenishment: Decimal
    severity: Literal["critical", "watch"]


def estimate_cash_liquidity(
    balance: Decimal,
    total_inflows: Decimal,
    total_outflows: Decimal,
    observed_days: int,
) -> CashLiquidityEstimate | None:
    average_daily_net_outflow = max(
        ZERO,
        (total_outflows - total_inflows) / Decimal(LIQUIDITY_HISTORY_DAYS),
    )
    recommended_replenishment = max(
        ZERO,
        average_daily_net_outflow * LIQUIDITY_ALERT_DAYS - balance,
    )
    if balance <= ZERO:
        return CashLiquidityEstimate(
            average_daily_net_outflow,
            ZERO,
            recommended_replenishment,
            "critical",
        )
    if observed_days < LIQUIDITY_MIN_OBSERVED_DAYS or average_daily_net_outflow <= ZERO:
        return None

    estimated_days_remaining = balance / average_daily_net_outflow
    if estimated_days_remaining > LIQUIDITY_ALERT_DAYS:
        return None
    return CashLiquidityEstimate(
        average_daily_net_outflow,
        estimated_days_remaining,
        recommended_replenishment,
        "critical" if estimated_days_remaining <= Decimal("1") else "watch",
    )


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


async def cash_session_totals(
    session: AsyncSession,
    cash_session: CashSession,
) -> tuple[Decimal, Decimal]:
    collected_expression = Operation.amount_sent + case(
        (Operation.sender_pays_fee.is_(True), Operation.fee_amount),
        else_=ZERO,
    )
    deposits = await session.scalar(
        select(func.coalesce(func.sum(collected_expression), ZERO)).where(
            Operation.deposit_cash_session_id == cash_session.id,
        )
    )
    payouts = await session.scalar(
        select(func.coalesce(func.sum(Operation.amount_to_receive), ZERO)).where(
            Operation.payout_cash_session_id == cash_session.id,
        )
    )
    refunds = await session.scalar(
        select(func.coalesce(func.sum(Operation.refund_amount), ZERO)).where(
            Operation.refund_cash_session_id == cash_session.id,
        )
    )
    return deposits or ZERO, (payouts or ZERO) + (refunds or ZERO)


def cash_session_adjustment_total(cash_session: CashSession) -> Decimal:
    return sum(
        (
            adjustment.amount if adjustment.direction == "in" else -adjustment.amount
            for adjustment in cash_session.adjustments
        ),
        ZERO,
    )


async def cash_session_balance(
    session: AsyncSession,
    cash_session: CashSession,
) -> Decimal:
    deposits, payouts = await cash_session_totals(session, cash_session)
    return (
        cash_session.opening_balance
        + deposits
        - payouts
        + cash_session_adjustment_total(cash_session)
    )


async def cash_sessions_totals(
    session: AsyncSession,
    cash_sessions: list[CashSession],
) -> dict[UUID, tuple[Decimal, Decimal]]:
    session_ids = [cash_session.id for cash_session in cash_sessions]
    if not session_ids:
        return {}
    collected_expression = Operation.amount_sent + case(
        (Operation.sender_pays_fee.is_(True), Operation.fee_amount),
        else_=ZERO,
    )
    deposit_rows = await session.execute(
        select(
            Operation.deposit_cash_session_id,
            func.coalesce(func.sum(collected_expression), ZERO),
        )
        .where(Operation.deposit_cash_session_id.in_(session_ids))
        .group_by(Operation.deposit_cash_session_id)
    )
    payout_rows = await session.execute(
        select(
            Operation.payout_cash_session_id,
            func.coalesce(func.sum(Operation.amount_to_receive), ZERO),
        )
        .where(Operation.payout_cash_session_id.in_(session_ids))
        .group_by(Operation.payout_cash_session_id)
    )
    refund_rows = await session.execute(
        select(
            Operation.refund_cash_session_id,
            func.coalesce(func.sum(Operation.refund_amount), ZERO),
        )
        .where(Operation.refund_cash_session_id.in_(session_ids))
        .group_by(Operation.refund_cash_session_id)
    )
    deposits = {row[0]: row[1] for row in deposit_rows.all()}
    payouts = {row[0]: row[1] for row in payout_rows.all()}
    refunds = {row[0]: row[1] for row in refund_rows.all()}
    return {
        session_id: (
            deposits.get(session_id, ZERO) or ZERO,
            (payouts.get(session_id, ZERO) or ZERO)
            + (refunds.get(session_id, ZERO) or ZERO),
        )
        for session_id in session_ids
    }


def cash_session_options():
    return (
        selectinload(CashSession.point),
        selectinload(CashSession.opener),
        selectinload(CashSession.closer),
        selectinload(CashSession.adjustments),
    )


async def serialize_cash_session(
    session: AsyncSession,
    cash_session: CashSession,
    totals: tuple[Decimal, Decimal] | None = None,
) -> CashSessionSummary:
    deposits, payouts = totals or await cash_session_totals(session, cash_session)
    return CashSessionSummary(
        id=cash_session.id,
        point=PointSummary.model_validate(cash_session.point),
        currency=cash_session.currency,
        opened_by=CashClosingActorSummary(
            id=cash_session.opener.id,
            full_name=cash_session.opener.full_name,
            phone=cash_session.opener.phone,
        ),
        opened_at=cash_session.opened_at,
        opening_balance=cash_session.opening_balance,
        opening_expected_balance=cash_session.opening_expected_balance,
        opening_variance=cash_session.opening_variance,
        closed_by=(
            CashClosingActorSummary(
                id=cash_session.closer.id,
                full_name=cash_session.closer.full_name,
                phone=cash_session.closer.phone,
            )
            if cash_session.closer is not None
            else None
        ),
        closed_at=cash_session.closed_at,
        cash_deposits=deposits,
        cash_payouts=payouts,
        adjustment_total=cash_session.adjustment_total,
        theoretical_balance=cash_session.theoretical_balance,
        counted_balance=cash_session.counted_balance,
        variance=cash_session.variance,
        adjustments=[
            CashSessionAdjustmentSummary(
                id=adjustment.id,
                direction=adjustment.direction,
                amount=adjustment.amount,
                reason=adjustment.reason,
                created_at=adjustment.created_at,
            )
            for adjustment in cash_session.adjustments
        ],
    )
