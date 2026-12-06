import csv
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from io import StringIO
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import Date, Numeric, String, case, cast, func, literal, or_, select, union_all
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..auth_schemas import UserSummary
from ..database import DatabaseSession
from ..models import (
    AuditEvent,
    CashClosing,
    CashAlertConfig,
    CashSession,
    CashSessionAdjustment,
    FeeRule,
    Operation,
    OperationEvent,
    PointAgent,
    PointOfSale,
    Role,
    User,
)
from ..operations_schemas import (
    AdminFinancialReportResponse,
    CashAlertSettingsRequest,
    CashAlertSettingsSummary,
    CashAlertSummary,
    CashAlertsResponse,
    AdminDashboardDay,
    AdminLiquidityForecast,
    AdminDashboardPeriodComparison,
    AdminDashboardSummary,
    AdminOperationActorSummary,
    AdminOperationEventSummary,
    AdminOperationSummary,
    AdminOperationsResponse,
    AgentAssignmentRequest,
    AgentReassignmentRequest,
    AgentAssignmentSummary,
    AuditEventSummary,
    AuditEventsResponse,
    AdminPointSummary,
    CashClosingAdjustmentSummary,
    CashClosingsResponse,
    CashClosingSummary,
    CashClosingActorSummary,
    OperationReceiptSummary,
    OperationCancellationRequest,
    FeeRuleRequest,
    FeeRuleSummary,
    FinancialReportOperationRow,
    FinancialReportPayoutRow,
    PointCreateRequest,
    PointNameUpdateRequest,
    PointSummary,
)
from ..security import CurrentUser, require_csrf, require_roles
from ..cash_controls import (
    LIQUIDITY_HISTORY_DAYS,
    cash_session_adjustment_total,
    cash_session_options,
    cash_sessions_totals,
    estimate_cash_liquidity,
    serialize_cash_session,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])
COUNTRY_CURRENCIES = {"SN": "XOF", "TD": "XAF"}
CANCELLED_STATUSES = ("cancelled", "cancelled_pending_refund", "cancelled_refunded")
PARITY_EXCHANGE_RATE = Decimal("1")
POINT_TIMEZONES = {
    "SN": timezone.utc,
    "TD": timezone(timedelta(hours=1)),
}


def serialize_fee_rule(rule: FeeRule) -> FeeRuleSummary:
    return FeeRuleSummary(
        source_country=rule.source_country,
        destination_country=rule.destination_country,
        fee_percent=rule.fee_rate * Decimal("100"),
        exchange_rate=PARITY_EXCHANGE_RATE,
        active=rule.active,
    )


def serialize_admin_actor(user: User | None) -> AdminOperationActorSummary | None:
    if user is None:
        return None
    return AdminOperationActorSummary(id=user.id, full_name=user.full_name, phone=user.phone)


def serialize_admin_operation(operation: Operation) -> AdminOperationSummary:
    return AdminOperationSummary(
        id=operation.id,
        receipt_number=operation.receipt_number,
        sender_name=operation.sender_name,
        sender_phone=operation.sender_phone,
        recipient_name=operation.recipient_name,
        recipient_phone=operation.recipient_phone,
        source_country=operation.source_country,
        destination_country=operation.destination_country,
        source_currency=operation.source_currency,
        destination_currency=operation.destination_currency,
        amount_sent=operation.amount_sent,
        fee_percent=operation.fee_rate * Decimal("100"),
        fee_amount=operation.fee_amount,
        exchange_rate=operation.exchange_rate,
        amount_to_receive=operation.amount_to_receive,
        sender_pays_fee=operation.sender_pays_fee,
        payout_method=operation.payout_method,
        payout_reference=operation.payout_reference,
        payout_fee_amount=operation.payout_fee_amount,
        source_point=PointSummary.model_validate(operation.source_point),
        destination_point=PointSummary.model_validate(operation.destination_point),
        status=operation.status,
        created_at=operation.created_at,
        paid_at=operation.paid_at,
        qr_reference=None,
        recorded_by=AdminOperationActorSummary(
            id=operation.recorder.id,
            full_name=operation.recorder.full_name,
            phone=operation.recorder.phone,
        ),
        paid_by=serialize_admin_actor(operation.payout_agent),
        cancelled_by=serialize_admin_actor(operation.cancellation_agent),
        cancelled_at=operation.cancelled_at,
        cancellation_reason=operation.cancellation_reason,
        refund_amount=operation.refund_amount,
        refunded_by=(
            AdminOperationActorSummary(
                id=operation.refund_agent.id,
                full_name=operation.refund_agent.full_name,
                phone=operation.refund_agent.phone,
            )
            if operation.refunded_by and operation.refund_agent
            else None
        ),
        refunded_at=operation.refunded_at,
        events=[
            AdminOperationEventSummary(
                event_type=event.event_type,
                reason=event.reason,
                created_at=event.created_at,
                actor=AdminOperationActorSummary(
                    id=event.actor.id,
                    full_name=event.actor.full_name,
                    phone=event.actor.phone,
                ),
            )
            for event in sorted(operation.events, key=lambda item: item.created_at)
        ],
    )


@router.post(
    "/operations/{operation_id}/cancel",
    response_model=AdminOperationSummary,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def cancel_admin_operation(
    operation_id: UUID,
    payload: OperationCancellationRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> AdminOperationSummary:
    operation = await session.scalar(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.recorder),
            selectinload(Operation.payout_agent),
            selectinload(Operation.cancellation_agent),
            selectinload(Operation.refund_agent),
            selectinload(Operation.events).selectinload(OperationEvent.actor),
        )
        .where(Operation.id == operation_id)
        .with_for_update()
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transfert introuvable.",
        )
    if operation.status != "awaiting_payout":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Seul un transfert en attente de paiement peut être annulé.",
        )

    now = datetime.now(timezone.utc)
    refund_amount = operation.amount_sent
    if operation.sender_pays_fee:
        refund_amount += operation.fee_amount
    operation.status = "cancelled_pending_refund"
    operation.cancelled_by = user.id
    operation.cancellation_agent = user
    operation.cancelled_at = now
    operation.cancellation_reason = payload.reason
    operation.refund_amount = refund_amount
    operation.events.append(
        OperationEvent(
            operation_id=operation.id,
            actor_id=user.id,
            actor=user,
            event_type="operation_cancelled",
            reason=(
                f"{payload.reason} Remboursement en attente: "
                f"{refund_amount} {operation.source_currency}."
            ),
            created_at=now,
        )
    )
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="operation_cancelled",
            entity_type="operation",
            entity_id=operation.id,
            details={
                "reason": payload.reason,
                "refund_amount": str(refund_amount),
                "currency": operation.source_currency,
                "refund_status": "pending",
            },
            created_at=now,
        )
    )
    await session.commit()
    return serialize_admin_operation(operation)


async def build_admin_liquidity_forecasts(
    session: DatabaseSession,
    active_sessions: list[CashSession],
) -> list[AdminLiquidityForecast]:
    if not active_sessions:
        return []

    point_ids = list({cash_session.point_id for cash_session in active_sessions})
    session_totals = await cash_sessions_totals(session, active_sessions)
    now = datetime.now(timezone.utc)
    history_start = now - timedelta(days=LIQUIDITY_HISTORY_DAYS)
    zero = literal(Decimal("0"), type_=Numeric(18, 2))
    collected_expression = Operation.amount_sent + case(
        (Operation.sender_pays_fee.is_(True), Operation.fee_amount),
        else_=Decimal("0"),
    )

    movements = union_all(
        select(
            CashSession.point_id.label("point_id"),
            CashSession.currency.label("currency"),
            cast(Operation.created_at, Date).label("movement_day"),
            collected_expression.label("cash_in"),
            zero.label("cash_out"),
        )
        .join(CashSession, Operation.deposit_cash_session_id == CashSession.id)
        .where(
            CashSession.point_id.in_(point_ids),
            Operation.created_at >= history_start,
            Operation.created_at < now,
        ),
        select(
            CashSession.point_id.label("point_id"),
            CashSession.currency.label("currency"),
            cast(Operation.paid_at, Date).label("movement_day"),
            zero.label("cash_in"),
            Operation.amount_to_receive.label("cash_out"),
        )
        .join(CashSession, Operation.payout_cash_session_id == CashSession.id)
        .where(
            CashSession.point_id.in_(point_ids),
            Operation.status == "paid",
            Operation.payout_method == "cash",
            Operation.paid_at >= history_start,
            Operation.paid_at < now,
        ),
        select(
            CashSession.point_id.label("point_id"),
            CashSession.currency.label("currency"),
            cast(Operation.refunded_at, Date).label("movement_day"),
            zero.label("cash_in"),
            Operation.refund_amount.label("cash_out"),
        )
        .join(CashSession, Operation.refund_cash_session_id == CashSession.id)
        .where(
            CashSession.point_id.in_(point_ids),
            Operation.status == "cancelled_refunded",
            Operation.refunded_at >= history_start,
            Operation.refunded_at < now,
        ),
        select(
            CashSession.point_id.label("point_id"),
            CashSession.currency.label("currency"),
            cast(CashSessionAdjustment.created_at, Date).label("movement_day"),
            case(
                (CashSessionAdjustment.direction == "in", CashSessionAdjustment.amount),
                else_=zero,
            ).label("cash_in"),
            case(
                (CashSessionAdjustment.direction == "out", CashSessionAdjustment.amount),
                else_=zero,
            ).label("cash_out"),
        )
        .join(CashSession, CashSessionAdjustment.cash_session_id == CashSession.id)
        .where(
            CashSession.point_id.in_(point_ids),
            CashSessionAdjustment.created_at >= history_start,
            CashSessionAdjustment.created_at < now,
        ),
    ).subquery()
    activity_rows = await session.execute(
        select(
            movements.c.point_id,
            movements.c.currency,
            func.sum(movements.c.cash_in).label("cash_in"),
            func.sum(movements.c.cash_out).label("cash_out"),
            func.count(func.distinct(movements.c.movement_day)).label("observed_days"),
        ).group_by(movements.c.point_id, movements.c.currency)
    )
    activity_by_point = {
        (row.point_id, row.currency): (
            row.cash_in or Decimal("0"),
            row.cash_out or Decimal("0"),
            row.observed_days or 0,
        )
        for row in activity_rows.all()
    }

    forecasts = []
    for cash_session in active_sessions:
        deposits, payouts = session_totals[cash_session.id]
        balance = (
            cash_session.opening_balance
            + deposits
            - payouts
            + cash_session_adjustment_total(cash_session)
        )
        cash_in, cash_out, observed_days = activity_by_point.get(
            (cash_session.point_id, cash_session.currency),
            (Decimal("0"), Decimal("0"), 0),
        )
        estimate = estimate_cash_liquidity(
            balance,
            cash_in,
            cash_out,
            observed_days,
        )
        if estimate is None:
            continue
        forecasts.append(
            AdminLiquidityForecast(
                point=PointSummary.model_validate(cash_session.point),
                currency=cash_session.currency,
                balance=balance,
                average_daily_net_outflow=estimate.average_daily_net_outflow,
                estimated_days_remaining=estimate.estimated_days_remaining,
                recommended_replenishment=estimate.recommended_replenishment,
                observed_days=observed_days,
                history_days=LIQUIDITY_HISTORY_DAYS,
                severity=estimate.severity,
            )
        )
    return sorted(forecasts, key=lambda forecast: forecast.estimated_days_remaining)


@router.get(
    "/dashboard",
    response_model=AdminDashboardSummary,
    dependencies=[Depends(require_roles("admin"))],
)
async def get_dashboard_summary(session: DatabaseSession) -> AdminDashboardSummary:
    today = datetime.now(timezone.utc).date()
    history_start_day = today - timedelta(days=179)
    window_start = datetime.combine(history_start_day, time.min, tzinfo=timezone.utc)
    window_end = datetime.combine(today + timedelta(days=1), time.min, tzinfo=timezone.utc)

    clients, agents, active_points, active_assignments, total_operations, awaiting, paid, cancelled = (
        await session.scalar(select(func.count(User.id)).join(User.role).where(Role.name == "client")),
        await session.scalar(
            select(func.count(User.id)).join(User.role).where(Role.name == "agent", User.status == "active")
        ),
        await session.scalar(
            select(func.count(PointOfSale.id)).where(PointOfSale.active.is_(True))
        ),
        await session.scalar(
            select(func.count()).select_from(PointAgent).where(PointAgent.ended_at.is_(None))
        ),
        await session.scalar(select(func.count(Operation.id))),
        await session.scalar(
            select(func.count(Operation.id)).where(Operation.status == "awaiting_payout")
        ),
        await session.scalar(select(func.count(Operation.id)).where(Operation.status == "paid")),
        await session.scalar(
            select(func.count(Operation.id)).where(Operation.status.in_(CANCELLED_STATUSES))
        ),
    )
    day_column = cast(Operation.created_at, Date)
    daily_rows = await session.execute(
        select(
            day_column.label("day"),
            func.count(Operation.id).label("total"),
            func.count(case((Operation.status == "paid", Operation.id))).label("paid"),
        )
        .where(Operation.created_at >= window_start, Operation.created_at < window_end)
        .group_by(day_column)
        .order_by(day_column)
    )
    daily_by_date = {
        row.day: AdminDashboardDay(day=row.day, total=row.total, paid=row.paid)
        for row in daily_rows.all()
    }

    daily_operations = [
        daily_by_date.get(day, AdminDashboardDay(day=day, total=0, paid=0))
        for day in (today - timedelta(days=offset) for offset in range(89, -1, -1))
    ]
    period_comparisons = []
    for days in (7, 30, 90):
        current_start = today - timedelta(days=days - 1)
        previous_start = current_start - timedelta(days=days)
        current_period = [
            daily_by_date.get(current_start + timedelta(days=offset))
            for offset in range(days)
        ]
        previous_period = [
            daily_by_date.get(previous_start + timedelta(days=offset))
            for offset in range(days)
        ]
        period_comparisons.append(
            AdminDashboardPeriodComparison(
                days=days,
                total=sum(point.total for point in current_period if point),
                paid=sum(point.paid for point in current_period if point),
                previous_total=sum(point.total for point in previous_period if point),
                previous_paid=sum(point.paid for point in previous_period if point),
            )
        )

    active_cash_sessions = list(
        await session.scalars(
            select(CashSession)
            .options(*cash_session_options())
            .where(CashSession.closed_at.is_(None))
        )
    )
    liquidity_forecasts = await build_admin_liquidity_forecasts(
        session,
        active_cash_sessions,
    )

    return AdminDashboardSummary(
        clients=clients or 0,
        agents=agents or 0,
        active_points=active_points or 0,
        active_assignments=active_assignments or 0,
        total_operations=total_operations or 0,
        awaiting_payout=awaiting or 0,
        paid_operations=paid or 0,
        cancelled_operations=cancelled or 0,
        last_seven_days=daily_operations[-7:],
        daily_operations=daily_operations,
        period_comparisons=period_comparisons,
        liquidity_forecasts=liquidity_forecasts,
    )


@router.get(
    "/operations",
    response_model=AdminOperationsResponse,
    dependencies=[Depends(require_roles("admin"))],
)
async def list_admin_operations(
    session: DatabaseSession,
    status_filter: Literal[
        "awaiting_payout",
        "paid",
        "cancelled",
        "cancelled_pending_refund",
        "cancelled_refunded",
    ] | None = Query(
        default=None,
        alias="status",
    ),
    search: str | None = Query(default=None, min_length=1, max_length=100),
    source_point_id: UUID | None = None,
    destination_point_id: UUID | None = None,
    recorded_by: UUID | None = None,
    paid_by: UUID | None = None,
    created_start_date: date | None = None,
    created_end_date: date | None = None,
    paid_start_date: date | None = None,
    paid_end_date: date | None = None,
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AdminOperationsResponse:
    if (
        created_start_date is not None
        and created_end_date is not None
        and created_end_date < created_start_date
    ) or (
        paid_start_date is not None
        and paid_end_date is not None
        and paid_end_date < paid_start_date
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La date de fin doit être égale ou postérieure à la date de début.",
        )

    filters = []
    if status_filter == "cancelled":
        filters.append(Operation.status.in_(CANCELLED_STATUSES))
    elif status_filter is not None:
        filters.append(Operation.status == status_filter)
    if source_point_id is not None:
        filters.append(Operation.source_point_id == source_point_id)
    if destination_point_id is not None:
        filters.append(Operation.destination_point_id == destination_point_id)
    if recorded_by is not None:
        filters.append(Operation.recorded_by == recorded_by)
    if paid_by is not None:
        filters.append(Operation.paid_by == paid_by)
    if created_start_date is not None:
        filters.append(
            Operation.created_at
            >= datetime.combine(created_start_date, time.min, tzinfo=timezone.utc)
        )
    if created_end_date is not None:
        filters.append(
            Operation.created_at
            < datetime.combine(created_end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
        )
    if paid_start_date is not None:
        filters.append(
            Operation.paid_at
            >= datetime.combine(paid_start_date, time.min, tzinfo=timezone.utc)
        )
    if paid_end_date is not None:
        filters.append(
            Operation.paid_at
            < datetime.combine(paid_end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
        )

    normalized_search = search.strip() if search else ""
    if normalized_search:
        pattern = f"%{normalized_search}%"
        actor_match = or_(User.full_name.ilike(pattern), User.phone.ilike(pattern))
        point_match = or_(PointOfSale.name.ilike(pattern), PointOfSale.city.ilike(pattern))
        filters.append(
            or_(
                Operation.receipt_number.ilike(pattern),
                Operation.sender_name.ilike(pattern),
                Operation.sender_phone.ilike(pattern),
                Operation.recipient_name.ilike(pattern),
                Operation.recipient_phone.ilike(pattern),
                Operation.payout_reference.ilike(pattern),
                Operation.cancellation_reason.ilike(pattern),
                Operation.recorder.has(actor_match),
                Operation.payout_agent.has(actor_match),
                Operation.cancellation_agent.has(actor_match),
                Operation.source_point.has(point_match),
                Operation.destination_point.has(point_match),
                Operation.events.any(
                    or_(
                        OperationEvent.event_type.ilike(pattern),
                        OperationEvent.reason.ilike(pattern),
                        OperationEvent.actor.has(actor_match),
                    )
                ),
            )
        )

    total = await session.scalar(select(func.count(Operation.id)).where(*filters))
    operations = await session.scalars(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.recorder),
            selectinload(Operation.payout_agent),
            selectinload(Operation.cancellation_agent),
            selectinload(Operation.refund_agent),
            selectinload(Operation.events).selectinload(OperationEvent.actor),
        )
        .where(*filters)
        .order_by(Operation.created_at.desc(), Operation.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return AdminOperationsResponse(
        items=[serialize_admin_operation(operation) for operation in operations],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/operations/{operation_id}/receipt",
    response_model=OperationReceiptSummary,
    dependencies=[Depends(require_roles("admin"))],
)
async def get_admin_operation_receipt(
    operation_id: UUID,
    session: DatabaseSession,
) -> OperationReceiptSummary:
    operation = await session.scalar(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(Operation.id == operation_id)
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reçu introuvable.",
        )
    return OperationReceiptSummary(
        id=operation.id,
        receipt_number=operation.receipt_number,
        sender_name=operation.sender_name,
        sender_phone=operation.sender_phone,
        recipient_name=operation.recipient_name,
        recipient_phone=operation.recipient_phone,
        source_country=operation.source_country,
        destination_country=operation.destination_country,
        source_currency=operation.source_currency,
        destination_currency=operation.destination_currency,
        amount_sent=operation.amount_sent,
        fee_percent=operation.fee_rate * Decimal("100"),
        fee_amount=operation.fee_amount,
        exchange_rate=operation.exchange_rate,
        amount_to_receive=operation.amount_to_receive,
        sender_pays_fee=operation.sender_pays_fee,
        payout_method=operation.payout_method,
        payout_reference=operation.payout_reference,
        payout_fee_amount=operation.payout_fee_amount,
        source_point=PointSummary.model_validate(operation.source_point),
        destination_point=PointSummary.model_validate(operation.destination_point),
        status=operation.status,
        created_at=operation.created_at,
        paid_at=operation.paid_at,
        qr_reference=operation.receipt.qr_reference if operation.receipt else None,
        recipient_signature_data_url=(
            getattr(operation.receipt, "recipient_signature_data_url", None)
            if operation.receipt
            else None
        ),
        refund_amount=operation.refund_amount,
        refunded_by=(
            AdminOperationActorSummary(
                id=operation.refund_agent.id,
                full_name=operation.refund_agent.full_name,
                phone=operation.refund_agent.phone,
            )
            if operation.refunded_by and operation.refund_agent
            else None
        ),
        refunded_at=operation.refunded_at,
    )


@router.get(
    "/points",
    response_model=list[AdminPointSummary],
    dependencies=[Depends(require_roles("admin"))],
)
async def list_points(session: DatabaseSession) -> list[AdminPointSummary]:
    points = list(await session.scalars(
        select(PointOfSale).order_by(PointOfSale.country_code, PointOfSale.city, PointOfSale.name)
    ))
    point_ids = [point.id for point in points]
    active_sessions = (
        list(
            await session.scalars(
                select(CashSession)
                .options(*cash_session_options())
                .where(
                    CashSession.point_id.in_(point_ids),
                    CashSession.closed_at.is_(None),
                )
            )
        )
        if point_ids
        else []
    )
    totals = await cash_sessions_totals(session, active_sessions)
    sessions_by_point = {
        cash_session.point_id: await serialize_cash_session(
            session,
            cash_session,
            totals[cash_session.id],
        )
        for cash_session in active_sessions
    }
    return [
        AdminPointSummary(
            **PointSummary.model_validate(point).model_dump(),
            active_cash_session=sessions_by_point.get(point.id),
        )
        for point in points
    ]


@router.post(
    "/points",
    response_model=PointSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def create_point(
    payload: PointCreateRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> PointSummary:
    point = PointOfSale(
        name=payload.name,
        city=payload.city,
        country_code=payload.country_code,
        active=True,
    )
    session.add(point)
    await session.flush()
    session.add(
        AuditEvent(
            actor_id=actor.id,
            action="point_created",
            entity_type="point",
            entity_id=point.id,
            details={
                "name": point.name,
                "city": point.city,
                "country_code": point.country_code,
                "reason": "Création d’un point de vente.",
            },
        )
    )
    await session.commit()
    return PointSummary.model_validate(point)


@router.patch(
    "/points/{point_id}",
    response_model=PointSummary,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def update_point_name(
    point_id: UUID,
    payload: PointNameUpdateRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> PointSummary:
    point = await session.scalar(
        select(PointOfSale).where(PointOfSale.id == point_id).with_for_update()
    )
    if point is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Point de vente introuvable.",
        )

    previous_name = point.name
    point.name = payload.name
    session.add(
        AuditEvent(
            actor_id=actor.id,
            action="point_renamed",
            entity_type="point",
            entity_id=point.id,
            details={
                "previous_name": previous_name,
                "name": point.name,
            },
        )
    )
    await session.commit()
    return PointSummary.model_validate(point)


@router.get(
    "/agents",
    response_model=list[UserSummary],
    dependencies=[Depends(require_roles("admin"))],
)
async def list_agents(session: DatabaseSession) -> list[UserSummary]:
    agents = await session.scalars(
        select(User)
        .join(User.role)
        .where(Role.name == "agent", User.status == "active")
        .order_by(User.full_name)
    )
    return [
        UserSummary(
            id=agent.id,
            full_name=agent.full_name,
            phone=agent.phone,
            role="agent",
            address=agent.address,
            country_code=agent.country_code,
            city=agent.city,
        )
        for agent in agents
    ]


@router.get(
    "/clients",
    response_model=list[UserSummary],
    response_model_exclude_none=True,
    dependencies=[Depends(require_roles("admin"))],
)
async def list_clients(session: DatabaseSession) -> list[UserSummary]:
    clients = await session.scalars(
        select(User)
        .join(User.role)
        .where(Role.name == "client")
        .order_by(User.full_name, User.phone)
    )
    return [
        UserSummary(id=client.id, full_name=client.full_name, phone=client.phone, role="client")
        for client in clients
    ]


@router.get(
    "/point-agents",
    response_model=list[AgentAssignmentSummary],
    dependencies=[Depends(require_roles("admin"))],
)
async def list_agent_assignments(
    session: DatabaseSession,
) -> list[AgentAssignmentSummary]:
    assignments = await session.scalars(
        select(PointAgent)
        .options(selectinload(PointAgent.point), selectinload(PointAgent.agent))
        .where(PointAgent.ended_at.is_(None))
        .order_by(PointAgent.assigned_at.desc())
    )
    return [
        AgentAssignmentSummary(
            point_id=assignment.point_id,
            agent_id=assignment.agent_id,
            agent_name=assignment.agent.full_name,
            agent_phone=assignment.agent.phone,
            point=PointSummary.model_validate(assignment.point),
            assigned_at=assignment.assigned_at,
        )
        for assignment in assignments
    ]


@router.post(
    "/point-agents",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def assign_agent(
    payload: AgentAssignmentRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> None:
    point = await session.scalar(
        select(PointOfSale).where(PointOfSale.id == payload.point_id, PointOfSale.active.is_(True))
    )
    agent = await session.scalar(
        select(User)
        .join(User.role)
        .where(User.id == payload.agent_id, User.status == "active", Role.name == "agent")
        .with_for_update(of=User)
    )
    if point is None or agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Point de vente ou agent actif introuvable.",
        )
    if agent.country_code is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Renseignez le pays de résidence de cet agent avant son affectation.",
        )
    if agent.country_code != point.country_code:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un agent ne peut être affecté qu’à un point situé dans son pays.",
        )

    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.agent_id == agent.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Cet agent est déjà affecté à un point de vente. "
                "Utilisez l’action « Modifier le point »."
            ),
        )

    assignment = PointAgent(point_id=point.id, agent_id=agent.id)
    session.add(assignment)
    try:
        await session.flush()
        session.add(
            AuditEvent(
                actor_id=actor.id,
                action="agent_assigned_to_point",
                entity_type="point_assignment",
                entity_id=agent.id,
                details={
                    "point_id": str(point.id),
                    "point_name": point.name,
                    "agent_id": str(agent.id),
                    "agent_name": agent.full_name,
                    "reason": "Affectation d’un agent à un point de vente.",
                },
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cet agent a déjà une affectation active.",
        ) from error


@router.post(
    "/point-agents/reassign",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def reassign_agent(
    payload: AgentReassignmentRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> None:
    agent = await session.scalar(
        select(User)
        .join(User.role)
        .where(
            User.id == payload.agent_id,
            User.status == "active",
            Role.name == "agent",
        )
        .with_for_update(of=User)
    )
    target_point = await session.scalar(
        select(PointOfSale).where(
            PointOfSale.id == payload.point_id,
            PointOfSale.active.is_(True),
        )
    )
    assignment = await session.scalar(
        select(PointAgent)
        .options(selectinload(PointAgent.point))
        .where(
            PointAgent.point_id == payload.current_point_id,
            PointAgent.agent_id == payload.agent_id,
            PointAgent.ended_at.is_(None),
        )
        .with_for_update()
    )
    if agent is None or target_point is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Point de vente ou agent actif introuvable.",
        )
    if agent.country_code is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Renseignez le pays de résidence de cet agent avant sa réaffectation.",
        )
    if agent.country_code != target_point.country_code:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un agent ne peut être affecté qu’à un point situé dans son pays.",
        )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="L’affectation actuelle est introuvable.",
        )
    if assignment.point_id == target_point.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="L’agent est déjà affecté à ce point de vente.",
        )

    open_session = await session.scalar(
        select(CashSession.id)
        .where(
            CashSession.point_id == assignment.point_id,
            CashSession.opened_by == agent.id,
            CashSession.closed_at.is_(None),
        )
        .with_for_update()
    )
    if open_session is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="L’agent doit clôturer sa session de caisse avant sa réaffectation.",
        )

    now = datetime.now(timezone.utc)
    assignment_end = max(now, assignment.assigned_at + timedelta(microseconds=1))
    assignment.ended_at = assignment_end
    session.add(
        PointAgent(
            point_id=target_point.id,
            agent_id=agent.id,
            assigned_at=assignment_end,
        )
    )
    session.add(
        AuditEvent(
            actor_id=actor.id,
            action="agent_reassigned_to_point",
            entity_type="point_assignment",
            entity_id=agent.id,
            details={
                "agent_id": str(agent.id),
                "agent_name": agent.full_name,
                "previous_point_id": str(assignment.point_id),
                "previous_point_name": assignment.point.name
                if assignment.point is not None
                else str(assignment.point_id),
                "new_point_id": str(target_point.id),
                "new_point_name": target_point.name,
                "reason": payload.reason,
            },
            created_at=now,
        )
    )
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="L’affectation a changé entre-temps. Actualisez la page puis réessayez.",
        ) from error


@router.post(
    "/point-agents/end",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def end_agent_assignment(
    payload: AgentAssignmentRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> None:
    await session.scalar(
        select(User.id).where(User.id == payload.agent_id).with_for_update()
    )
    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.point_id == payload.point_id,
            PointAgent.agent_id == payload.agent_id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Affectation active introuvable.",
        )

    open_session = await session.scalar(
        select(CashSession.id)
        .where(
            CashSession.point_id == assignment.point_id,
            CashSession.opened_by == assignment.agent_id,
            CashSession.closed_at.is_(None),
        )
        .with_for_update()
    )
    if open_session is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="L’agent doit clôturer sa session de caisse avant la fin de son affectation.",
        )

    assignment.ended_at = max(
        datetime.now(timezone.utc),
        assignment.assigned_at + timedelta(microseconds=1),
    )
    session.add(
        AuditEvent(
            actor_id=actor.id,
            action="agent_assignment_ended",
            entity_type="point_assignment",
            entity_id=assignment.agent_id,
            details={
                "point_id": str(assignment.point_id),
                "agent_id": str(assignment.agent_id),
                "ended_at": assignment.ended_at.isoformat(),
                "reason": "Fin de l’affectation d’un agent à un point de vente.",
            },
        )
    )
    await session.commit()


@router.get(
    "/fee-rules",
    response_model=list[FeeRuleSummary],
    dependencies=[Depends(require_roles("admin"))],
)
async def list_fee_rules(session: DatabaseSession) -> list[FeeRuleSummary]:
    rules = await session.scalars(
        select(FeeRule).order_by(FeeRule.source_country, FeeRule.destination_country)
    )
    return [serialize_fee_rule(rule) for rule in rules]


@router.post(
    "/fee-rules",
    response_model=FeeRuleSummary,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def configure_fee_rule(
    payload: FeeRuleRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> FeeRuleSummary:
    rule = await session.scalar(
        select(FeeRule).where(
            FeeRule.source_country == payload.source_country,
            FeeRule.destination_country == payload.destination_country,
        )
    )
    previous_fee_percent = rule.fee_rate * Decimal("100") if rule is not None else None
    previous_active = rule.active if rule is not None else None
    fee_rate = payload.fee_percent / Decimal("100")
    if rule is None:
        rule = FeeRule(
            source_country=payload.source_country,
            destination_country=payload.destination_country,
            fee_rate=fee_rate,
            exchange_rate=PARITY_EXCHANGE_RATE,
            active=payload.active,
        )
        session.add(rule)
    else:
        rule.fee_rate = fee_rate
        rule.exchange_rate = PARITY_EXCHANGE_RATE
        rule.active = payload.active

    try:
        session.add(
            AuditEvent(
                actor_id=user.id,
                action="fee_rule_updated",
                entity_type="fee_rule",
                details={
                    "source_country": payload.source_country,
                    "destination_country": payload.destination_country,
                    "previous_fee_percent": (
                        str(previous_fee_percent) if previous_fee_percent is not None else None
                    ),
                    "previous_active": previous_active,
                    "fee_percent": str(payload.fee_percent),
                    "exchange_rate": str(PARITY_EXCHANGE_RATE),
                    "active": payload.active,
                    "reason": payload.reason or "Modification du tarif par un administrateur.",
                },
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette règle de frais est déjà en cours de modification.",
        ) from error

    return serialize_fee_rule(rule)


@router.get(
    "/cash-closings",
    response_model=CashClosingsResponse,
    dependencies=[Depends(require_roles("admin"))],
)
async def list_admin_cash_closings(
    session: DatabaseSession,
    point_id: UUID | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    limit: int = Query(default=100, ge=1, le=500),
) -> CashClosingsResponse:
    query = (
        select(CashClosing)
        .options(
            selectinload(CashClosing.point),
            selectinload(CashClosing.agent),
            selectinload(CashClosing.adjustments),
        )
        .order_by(CashClosing.business_date.desc(), CashClosing.closed_at.desc())
        .limit(limit)
    )
    if point_id is not None:
        query = query.where(CashClosing.point_id == point_id)
    if start_date is not None:
        query = query.where(CashClosing.business_date >= start_date)
    if end_date is not None:
        query = query.where(CashClosing.business_date <= end_date)
    closings = await session.scalars(query)
    return CashClosingsResponse(
        items=[serialize_cash_closing(item) for item in closings]
    )


@router.get(
    "/financial-report",
    response_model=AdminFinancialReportResponse,
    dependencies=[Depends(require_roles("admin"))],
)
async def get_admin_financial_report(
    session: DatabaseSession,
    start_date: date = Query(),
    end_date: date = Query(),
    point_id: UUID | None = None,
    agent_id: UUID | None = None,
) -> AdminFinancialReportResponse:
    return await build_admin_financial_report(
        session,
        start_date,
        end_date,
        point_id=point_id,
        agent_id=agent_id,
    )


@router.get(
    "/financial-report.csv",
    dependencies=[Depends(require_roles("admin"))],
)
async def export_admin_financial_report(
    session: DatabaseSession,
    start_date: date = Query(),
    end_date: date = Query(),
    point_id: UUID | None = None,
    agent_id: UUID | None = None,
) -> Response:
    report = await build_admin_financial_report(
        session,
        start_date,
        end_date,
        point_id=point_id,
        agent_id=agent_id,
    )
    buffer = StringIO()
    csv_writer = csv.writer(buffer)
    csv_writer.writerow(
        [
            "type",
            "point",
            "ville",
            "devise",
            "agent",
            "statut",
            "mode_paiement",
            "operations",
            "depots_encaisses",
            "frais",
            "montant_paye",
            "solde_theorique",
            "solde_compte",
            "ecart",
            "ajustement_net",
            "details_ajustements",
            "date",
        ]
    )
    for row in report.operations:
        csv_writer.writerow(
            [
                "operations",
                safe_csv_text(row.point_name),
                safe_csv_text(row.city),
                row.currency,
                safe_csv_text(row.agent_name),
                f"payées:{row.paid};attente:{row.pending};annulées:{row.cancelled};remboursées:{row.refunded}",
                "",
                row.operations,
                row.cash_collected,
                row.fees,
                "",
                "",
                "",
                "",
                "",
                "",
                "",
            ]
        )
    for row in report.payouts:
        csv_writer.writerow(
            [
                "paiements",
                safe_csv_text(row.point_name),
                safe_csv_text(row.city),
                row.currency,
                safe_csv_text(row.agent_name),
                "payé",
                row.payout_method,
                row.operations,
                "",
                "",
                row.paid_amount,
                "",
                "",
                "",
                "",
                "",
                "",
            ]
        )
    for row in report.cash_closings:
        csv_writer.writerow(
            [
                "cloture",
                safe_csv_text(row.point.name),
                safe_csv_text(row.point.city),
                row.currency,
                row.closed_by.full_name,
                "",
                "",
                "",
                row.cash_deposits,
                "",
                row.cash_payouts,
                row.theoretical_balance,
                row.counted_balance,
                row.variance,
                row.adjustment_total,
                " | ".join(
                    (
                        f"{adjustment.direction}:{adjustment.amount} - "
                        f"{safe_csv_text(adjustment.reason)}"
                    )
                    for adjustment in row.adjustments
                ),
                row.business_date.isoformat(),
            ]
        )
    for row in report.cash_sessions:
        csv_writer.writerow(
            [
                "session_caisse",
                safe_csv_text(row.point.name),
                safe_csv_text(row.point.city),
                row.currency,
                safe_csv_text(row.opened_by.full_name),
                (
                    f"ouverte:{row.opened_at.isoformat()};"
                    f"fermée:{row.closed_at.isoformat() if row.closed_at else 'non'}"
                ),
                "",
                "",
                row.cash_deposits,
                "",
                row.cash_payouts,
                row.theoretical_balance or "",
                row.counted_balance or "",
                row.variance or "",
                row.adjustment_total or "",
                " | ".join(
                    (
                        f"{adjustment.direction}:{adjustment.amount} - "
                        f"{safe_csv_text(adjustment.reason)}"
                    )
                    for adjustment in row.adjustments
                ),
                row.opened_at.date().isoformat(),
            ]
        )
    filename = f"rapport-financier-{start_date.isoformat()}-{end_date.isoformat()}.csv"
    return Response(
        content="\ufeff" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


def safe_csv_text(value: str) -> str:
    if value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return f"'{value}"
    return value


async def build_admin_financial_report(
    session: DatabaseSession,
    start_date: date,
    end_date: date,
    *,
    point_id: UUID | None = None,
    agent_id: UUID | None = None,
) -> AdminFinancialReportResponse:
    if end_date < start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La date de fin doit être égale ou postérieure à la date de début.",
        )
    start = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    collected_expression = Operation.amount_sent + case(
        (Operation.sender_pays_fee.is_(True), Operation.fee_amount),
        else_=Decimal("0"),
    )
    operation_filters = [Operation.created_at >= start, Operation.created_at < end]
    if point_id is not None:
        operation_filters.append(Operation.source_point_id == point_id)
    if agent_id is not None:
        operation_filters.append(Operation.recorded_by == agent_id)

    operation_rows = await session.execute(
        select(
            PointOfSale.id.label("point_id"),
            PointOfSale.name.label("point_name"),
            PointOfSale.city.label("city"),
            Operation.source_currency.label("currency"),
            User.id.label("agent_id"),
            User.full_name.label("agent_name"),
            func.count(Operation.id).label("operations"),
            func.count(case((Operation.status == "paid", Operation.id))).label("paid"),
            func.count(
                case((Operation.status == "awaiting_payout", Operation.id))
            ).label("pending"),
            func.count(
                case((Operation.status.in_(CANCELLED_STATUSES), Operation.id))
            ).label("cancelled"),
            func.coalesce(func.sum(collected_expression), 0).label("cash_collected"),
            func.coalesce(
                func.sum(
                    case(
                        (Operation.status == "paid", Operation.fee_amount),
                        else_=Decimal("0"),
                    )
                ),
                0,
            ).label("fees"),
            func.count(
                case((Operation.status == "cancelled_refunded", Operation.id))
            ).label("refunded"),
        )
        .join(PointOfSale, PointOfSale.id == Operation.source_point_id)
        .join(User, User.id == Operation.recorded_by)
        .where(*operation_filters)
        .group_by(
            PointOfSale.id,
            PointOfSale.name,
            PointOfSale.city,
            Operation.source_currency,
            User.id,
            User.full_name,
        )
        .order_by(PointOfSale.name, User.full_name, Operation.source_currency)
    )
    payout_filters = [
        Operation.status == "paid",
        Operation.paid_at >= start,
        Operation.paid_at < end,
    ]
    if point_id is not None:
        payout_filters.append(Operation.destination_point_id == point_id)
    if agent_id is not None:
        payout_filters.append(Operation.paid_by == agent_id)

    payout_rows = await session.execute(
        select(
            PointOfSale.id.label("point_id"),
            PointOfSale.name.label("point_name"),
            PointOfSale.city.label("city"),
            Operation.destination_currency.label("currency"),
            User.id.label("agent_id"),
            User.full_name.label("agent_name"),
            Operation.payout_method.label("payout_method"),
            func.count(Operation.id).label("operations"),
            func.coalesce(func.sum(Operation.amount_to_receive), 0).label("paid_amount"),
        )
        .join(PointOfSale, PointOfSale.id == Operation.destination_point_id)
        .join(User, User.id == Operation.paid_by)
        .where(*payout_filters)
        .group_by(
            PointOfSale.id,
            PointOfSale.name,
            PointOfSale.city,
            Operation.destination_currency,
            User.id,
            User.full_name,
            Operation.payout_method,
        )
        .order_by(PointOfSale.name, User.full_name, Operation.destination_currency, Operation.payout_method)
    )
    closing_query = (
        select(CashClosing)
        .options(
            selectinload(CashClosing.point),
            selectinload(CashClosing.agent),
            selectinload(CashClosing.adjustments),
        )
        .where(
            CashClosing.business_date >= start_date,
            CashClosing.business_date <= end_date,
        )
        .order_by(CashClosing.business_date, CashClosing.point_id, CashClosing.currency)
    )
    if point_id is not None:
        closing_query = closing_query.where(CashClosing.point_id == point_id)
    if agent_id is not None:
        closing_query = closing_query.where(CashClosing.closed_by == agent_id)
    closing_rows = await session.scalars(closing_query)

    cash_session_query = (
        select(CashSession)
        .options(*cash_session_options())
        .where(
            CashSession.opened_at < end,
            or_(CashSession.closed_at.is_(None), CashSession.closed_at >= start),
        )
        .order_by(CashSession.opened_at, CashSession.point_id)
        .limit(500)
    )
    if point_id is not None:
        cash_session_query = cash_session_query.where(CashSession.point_id == point_id)
    if agent_id is not None:
        cash_session_query = cash_session_query.where(CashSession.opened_by == agent_id)
    cash_session_rows = await session.scalars(cash_session_query)
    cash_sessions = list(cash_session_rows)
    session_totals = await cash_sessions_totals(session, cash_sessions)
    return AdminFinancialReportResponse(
        start_date=start_date,
        end_date=end_date,
        operations=[
            FinancialReportOperationRow(**dict(row._mapping))
            for row in operation_rows
        ],
        payouts=[
            FinancialReportPayoutRow(**dict(row._mapping))
            for row in payout_rows
        ],
        cash_closings=[serialize_cash_closing(item) for item in closing_rows],
        cash_sessions=[
            await serialize_cash_session(session, item, session_totals[item.id])
            for item in cash_sessions
        ],
    )


@router.get(
    "/audit-events",
    response_model=AuditEventsResponse,
    dependencies=[Depends(require_roles("admin"))],
)
async def list_audit_events(
    session: DatabaseSession,
    action: str | None = Query(default=None, min_length=1, max_length=100),
    entity_type: str | None = Query(default=None, min_length=1, max_length=50),
    actor_id: UUID | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    search: str | None = Query(default=None, min_length=1, max_length=100),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> AuditEventsResponse:
    filters = []
    if start_date is not None and end_date is not None and end_date < start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La date de fin doit être égale ou postérieure à la date de début.",
        )
    if action:
        filters.append(AuditEvent.action == action)
    if entity_type:
        filters.append(AuditEvent.entity_type == entity_type)
    if actor_id is not None:
        filters.append(AuditEvent.actor_id == actor_id)
    if start_date is not None:
        filters.append(
            AuditEvent.created_at
            >= datetime.combine(start_date, time.min, tzinfo=timezone.utc)
        )
    if end_date is not None:
        filters.append(
            AuditEvent.created_at
            < datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
        )
    normalized_search = search.strip() if search else ""
    if normalized_search:
        pattern = f"%{normalized_search}%"
        filters.append(
            or_(
                AuditEvent.action.ilike(pattern),
                AuditEvent.entity_type.ilike(pattern),
                cast(AuditEvent.entity_id, String).ilike(pattern),
                cast(AuditEvent.details, String).ilike(pattern),
                AuditEvent.actor.has(
                    or_(
                        User.full_name.ilike(pattern),
                        User.phone.ilike(pattern),
                    )
                ),
            )
        )
    total = await session.scalar(
        select(func.count(AuditEvent.id)).where(*filters)
    )
    events = await session.scalars(
        select(AuditEvent)
        .options(selectinload(AuditEvent.actor))
        .where(*filters)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return AuditEventsResponse(
        items=[
            AuditEventSummary(
                id=event.id,
                action=event.action,
                entity_type=event.entity_type,
                entity_id=event.entity_id,
                details=event.details,
                created_at=event.created_at,
                actor=CashClosingActorSummary(
                    id=event.actor.id,
                    full_name=event.actor.full_name,
                    phone=event.actor.phone,
                ),
            )
            for event in events
        ],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


def serialize_cash_alert_settings(
    settings: CashAlertConfig | None,
) -> CashAlertSettingsSummary:
    return CashAlertSettingsSummary(
        variance_threshold_xof=(
            settings.variance_threshold_xof if settings else Decimal("0")
        ),
        variance_threshold_xaf=(
            settings.variance_threshold_xaf if settings else Decimal("0")
        ),
        open_session_hours=settings.open_session_hours if settings else 12,
        updated_at=settings.updated_at if settings else None,
        updated_by=(
            CashClosingActorSummary(
                id=settings.updater.id,
                full_name=settings.updater.full_name,
                phone=settings.updater.phone,
            )
            if settings and settings.updater
            else None
        ),
    )


def variance_exceeds_threshold(value: Decimal | None, threshold: Decimal) -> bool:
    if value is None or value == 0:
        return False
    return threshold == 0 or abs(value) >= threshold


@router.get(
    "/cash-alerts",
    response_model=CashAlertsResponse,
    dependencies=[Depends(require_roles("admin"))],
)
async def list_cash_alerts(session: DatabaseSession) -> CashAlertsResponse:
    config = await session.scalar(
        select(CashAlertConfig)
        .options(selectinload(CashAlertConfig.updater))
        .where(CashAlertConfig.id == 1)
    )
    threshold_xof = config.variance_threshold_xof if config else Decimal("0")
    threshold_xaf = config.variance_threshold_xaf if config else Decimal("0")
    open_session_hours = config.open_session_hours if config else 12

    variance_filters = []
    for currency, threshold in (("XOF", threshold_xof), ("XAF", threshold_xaf)):
        if threshold == 0:
            variance_filters.extend(
                [
                    (CashSession.currency == currency)
                    & (CashSession.opening_variance != 0),
                    (CashSession.currency == currency) & (CashSession.variance != 0),
                ]
            )
        else:
            variance_filters.extend(
                [
                    (CashSession.currency == currency)
                    & (func.abs(CashSession.opening_variance) >= threshold),
                    (CashSession.currency == currency)
                    & (func.abs(CashSession.variance) >= threshold),
                ]
            )

    matching_sessions = await session.scalars(
        select(CashSession)
        .options(*cash_session_options())
        .where(or_(CashSession.closed_at.is_(None), *variance_filters))
        .order_by(CashSession.opened_at.desc())
        .limit(500)
    )
    now = datetime.now(timezone.utc)
    alerts: list[CashAlertSummary] = []
    for cash_session in matching_sessions:
        common = {
            "point": PointSummary.model_validate(cash_session.point),
            "currency": cash_session.currency,
            "opened_by": CashClosingActorSummary(
                id=cash_session.opener.id,
                full_name=cash_session.opener.full_name,
                phone=cash_session.opener.phone,
            ),
            "opened_at": cash_session.opened_at,
            "closed_at": cash_session.closed_at,
        }
        threshold = threshold_xof if cash_session.currency == "XOF" else threshold_xaf
        if cash_session.closed_at is None and open_session_hours > 0:
            elapsed = now - cash_session.opened_at
            if elapsed >= timedelta(hours=open_session_hours):
                alerts.append(
                    CashAlertSummary(
                        id=f"{cash_session.id}:open",
                        type="open_session",
                        **common,
                        amount=None,
                        threshold=Decimal(open_session_hours),
                        elapsed_hours=int(elapsed.total_seconds() // 3600),
                    )
                )
        if variance_exceeds_threshold(cash_session.opening_variance, threshold):
            alerts.append(
                CashAlertSummary(
                    id=f"{cash_session.id}:opening",
                    type="opening_variance",
                    **common,
                    amount=cash_session.opening_variance,
                    threshold=threshold,
                    elapsed_hours=None,
                )
            )
        if variance_exceeds_threshold(cash_session.variance, threshold):
            alerts.append(
                CashAlertSummary(
                    id=f"{cash_session.id}:closing",
                    type="closing_variance",
                    **common,
                    amount=cash_session.variance,
                    threshold=threshold,
                    elapsed_hours=None,
                )
            )

    return CashAlertsResponse(
        settings=serialize_cash_alert_settings(config),
        alerts=alerts,
    )


@router.put(
    "/cash-alert-settings",
    response_model=CashAlertSettingsSummary,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def update_cash_alert_settings(
    payload: CashAlertSettingsRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashAlertSettingsSummary:
    config = await session.scalar(
        select(CashAlertConfig)
        .options(selectinload(CashAlertConfig.updater))
        .where(CashAlertConfig.id == 1)
    )
    previous = serialize_cash_alert_settings(config)
    if config is None:
        config = CashAlertConfig(id=1)
        session.add(config)
    config.variance_threshold_xof = payload.variance_threshold_xof
    config.variance_threshold_xaf = payload.variance_threshold_xaf
    config.open_session_hours = payload.open_session_hours
    config.updated_by = user.id
    config.updater = user
    config.updated_at = datetime.now(timezone.utc)
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="cash_alert_settings_updated",
            entity_type="cash_alert_settings",
            details={
                "reason": payload.reason,
                "previous": {
                    "variance_threshold_xof": str(previous.variance_threshold_xof),
                    "variance_threshold_xaf": str(previous.variance_threshold_xaf),
                    "open_session_hours": previous.open_session_hours,
                },
                "updated": {
                    "variance_threshold_xof": str(payload.variance_threshold_xof),
                    "variance_threshold_xaf": str(payload.variance_threshold_xaf),
                    "open_session_hours": payload.open_session_hours,
                },
            },
        )
    )
    await session.commit()
    return CashAlertSettingsSummary(
        variance_threshold_xof=config.variance_threshold_xof,
        variance_threshold_xaf=config.variance_threshold_xaf,
        open_session_hours=config.open_session_hours,
        updated_at=config.updated_at,
        updated_by=CashClosingActorSummary(
            id=user.id,
            full_name=user.full_name,
            phone=user.phone,
        ),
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
