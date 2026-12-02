import secrets
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import Date, case, cast, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..database import DatabaseSession
from ..cash_controls import cash_closing_options, cash_closing_preview, serialize_cash_closing
from ..models import (
    AuditEvent,
    CashClosing,
    CashClosingAdjustment,
    FeeRule,
    Operation,
    OperationEvent,
    PointAgent,
    PointOfSale,
    Receipt,
)
from ..operations_schemas import (
    AgentOperationsResponse,
    AgentDashboardSummary,
    AgentPointsResponse,
    AdminDashboardDay,
    ClientOperationSummary,
    ClientOperationsResponse,
    CashClosingCreateRequest,
    CashClosingPreview,
    CashClosingsResponse,
    FeeRuleSummary,
    OperationCreateRequest,
    OperationQrScanRequest,
    OperationReceiptSummary,
    CashClosingSummary,
    RefundConfirmation,
    OperationSummary,
    OperationsResponse,
    PayoutConfirmation,
    PointSummary,
)
from ..security import CurrentUser, require_csrf, require_roles
from ..transfer_pricing import calculate_payout_amounts

router = APIRouter(prefix="/api")
COUNTRY_CURRENCIES = {"SN": "XOF", "TD": "XAF"}
WAVE_PAYOUT_FEE_RATE = Decimal("0.01")
CASH_CURRENCIES = {"SN": "XOF", "TD": "XAF"}
CANCELLED_STATUSES = ("cancelled", "cancelled_pending_refund", "cancelled_refunded")


@router.get(
    "/agent/cash-closings/preview",
    response_model=CashClosingPreview,
    dependencies=[Depends(require_roles("agent"))],
)
async def preview_agent_cash_closing(
    point_id: UUID,
    business_date: date,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashClosingPreview:
    point = await session.scalar(
        select(PointOfSale)
        .join(PointAgent, PointAgent.point_id == PointOfSale.id)
        .where(
            PointOfSale.id == point_id,
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if point is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vous n’êtes pas affecté à ce point de vente.",
        )
    return await cash_closing_preview(session, point, business_date)


@router.get(
    "/agent/cash-closings",
    response_model=CashClosingsResponse,
    dependencies=[Depends(require_roles("agent"))],
)
async def list_agent_cash_closings(
    user: CurrentUser,
    session: DatabaseSession,
    point_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> CashClosingsResponse:
    assigned_point_ids = select(PointAgent.point_id).where(
        PointAgent.agent_id == user.id,
        PointAgent.ended_at.is_(None),
    )
    query = (
        select(CashClosing)
        .options(*cash_closing_options())
        .where(CashClosing.point_id.in_(assigned_point_ids))
        .order_by(CashClosing.business_date.desc(), CashClosing.closed_at.desc())
        .limit(limit)
    )
    if point_id is not None:
        query = query.where(CashClosing.point_id == point_id)
    closings = await session.scalars(query)
    return CashClosingsResponse(items=[serialize_cash_closing(item) for item in closings])


@router.post(
    "/agent/cash-closings",
    response_model=CashClosingSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def close_agent_cash(
    payload: CashClosingCreateRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashClosingSummary:
    point = await session.scalar(
        select(PointOfSale)
        .join(PointAgent, PointAgent.point_id == PointOfSale.id)
        .where(
            PointOfSale.id == payload.point_id,
            PointOfSale.active.is_(True),
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if point is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vous n’êtes pas affecté à un point de vente actif.",
        )
    point_timezone = timezone(timedelta(hours=1)) if point.country_code == "TD" else timezone.utc
    if payload.business_date != datetime.now(point_timezone).date():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La clôture concerne uniquement la journée locale en cours.",
        )
    existing = await session.scalar(
        select(CashClosing.id).where(
            CashClosing.point_id == point.id,
            CashClosing.business_date == payload.business_date,
            CashClosing.currency == CASH_CURRENCIES[point.country_code],
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La caisse de ce point est déjà clôturée pour cette journée.",
        )

    preview = await cash_closing_preview(session, point, payload.business_date)
    adjustment_total = sum(
        (
            adjustment.amount if adjustment.direction == "in" else -adjustment.amount
            for adjustment in payload.adjustments
        ),
        Decimal("0"),
    )
    theoretical_balance = (
        payload.opening_balance
        + preview.cash_deposits
        - preview.cash_payouts
        + adjustment_total
    )
    closing = CashClosing(
        point_id=point.id,
        business_date=payload.business_date,
        currency=preview.currency,
        opening_balance=payload.opening_balance,
        cash_deposits=preview.cash_deposits,
        cash_payouts=preview.cash_payouts,
        adjustment_total=adjustment_total,
        theoretical_balance=theoretical_balance,
        counted_balance=payload.counted_balance,
        variance=payload.counted_balance - theoretical_balance,
        closed_by=user.id,
    )
    session.add(closing)
    try:
        await session.flush()
        session.add_all(
            [
                CashClosingAdjustment(
                    closing_id=closing.id,
                    direction=adjustment.direction,
                    amount=adjustment.amount,
                    reason=adjustment.reason,
                    recorded_by=user.id,
                )
                for adjustment in payload.adjustments
            ]
        )
        session.add(
            AuditEvent(
                actor_id=user.id,
                action="cash_closing_finalized",
                entity_type="cash_closing",
                entity_id=closing.id,
                details={
                    "point_id": str(point.id),
                    "business_date": payload.business_date.isoformat(),
                    "currency": preview.currency,
                    "theoretical_balance": str(theoretical_balance),
                    "counted_balance": str(payload.counted_balance),
                    "variance": str(payload.counted_balance - theoretical_balance),
                    "adjustment_count": len(payload.adjustments),
                },
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La clôture de cette caisse a déjà été enregistrée.",
        ) from error

    saved_closing = await session.scalar(
        select(CashClosing)
        .options(*cash_closing_options())
        .where(CashClosing.id == closing.id)
    )
    return serialize_cash_closing(saved_closing)


@router.get(
    "/agent/dashboard",
    response_model=AgentDashboardSummary,
    dependencies=[Depends(require_roles("agent"))],
)
async def get_agent_dashboard_summary(
    user: CurrentUser,
    session: DatabaseSession,
) -> AgentDashboardSummary:
    today = datetime.now(timezone.utc).date()
    first_day = today - timedelta(days=6)
    window_start = datetime.combine(first_day, time.min, tzinfo=timezone.utc)
    assigned_point_ids = select(PointAgent.point_id).where(
        PointAgent.agent_id == user.id,
        PointAgent.ended_at.is_(None),
    )
    operation_scope = or_(
        Operation.source_point_id.in_(assigned_point_ids),
        Operation.destination_point_id.in_(assigned_point_ids),
    )
    assigned_points, total, awaiting, paid, cancelled = (
        await session.scalar(
            select(func.count(func.distinct(PointAgent.point_id))).where(
                PointAgent.agent_id == user.id,
                PointAgent.ended_at.is_(None),
            )
        ),
        await session.scalar(select(func.count(Operation.id)).where(operation_scope)),
        await session.scalar(
            select(func.count(Operation.id)).where(
                operation_scope,
                Operation.status == "awaiting_payout",
            )
        ),
        await session.scalar(
            select(func.count(Operation.id)).where(operation_scope, Operation.status == "paid")
        ),
        await session.scalar(
            select(func.count(Operation.id)).where(
                operation_scope,
                Operation.status.in_(CANCELLED_STATUSES),
            )
        ),
    )
    day_column = cast(Operation.created_at, Date)
    daily_rows = await session.execute(
        select(
            day_column.label("day"),
            func.count(Operation.id).label("total"),
            func.count(case((Operation.status == "paid", Operation.id))).label("paid"),
        )
        .where(operation_scope, Operation.created_at >= window_start)
        .group_by(day_column)
        .order_by(day_column)
    )
    daily_by_date = {
        row.day: AdminDashboardDay(day=row.day, total=row.total, paid=row.paid)
        for row in daily_rows.all()
    }

    return AgentDashboardSummary(
        assigned_points=assigned_points or 0,
        total_operations=total or 0,
        awaiting_payout=awaiting or 0,
        paid_operations=paid or 0,
        cancelled_operations=cancelled or 0,
        last_seven_days=[
            daily_by_date.get(day, AdminDashboardDay(day=day, total=0, paid=0))
            for day in (first_day + timedelta(days=offset) for offset in range(7))
        ],
    )


def serialize_fee_rule(rule: FeeRule) -> FeeRuleSummary:
    return FeeRuleSummary(
        source_country=rule.source_country,
        destination_country=rule.destination_country,
        fee_percent=rule.fee_rate * Decimal("100"),
        exchange_rate=Decimal("1"),
        active=rule.active,
    )


def serialize_operation(operation: Operation) -> OperationSummary:
    return OperationSummary(
        id=operation.id,
        receipt_number=operation.receipt_number,
        sender_name=operation.sender_name,
        recipient_name=operation.recipient_name,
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
        refund_amount=operation.refund_amount,
        refunded_by=(
            {
                "id": operation.refund_agent.id,
                "full_name": operation.refund_agent.full_name,
                "phone": operation.refund_agent.phone,
            }
            if operation.refunded_by and operation.refund_agent
            else None
        ),
        refunded_at=operation.refunded_at,
    )


def serialize_operation_receipt(operation: Operation) -> OperationReceiptSummary:
    return OperationReceiptSummary(
        **serialize_operation(operation).model_dump(),
        sender_phone=operation.sender_phone,
        recipient_phone=operation.recipient_phone,
    )


def request_matches_operation(
    payload: OperationCreateRequest,
    operation: Operation,
) -> bool:
    return (
        payload.sender_name == operation.sender_name
        and payload.sender_phone == operation.sender_phone
        and payload.recipient_name == operation.recipient_name
        and payload.recipient_phone == operation.recipient_phone
        and payload.amount_sent == operation.amount_sent
        and payload.sender_pays_fee == operation.sender_pays_fee
        and payload.source_point_id == operation.source_point_id
        and payload.destination_point_id == operation.destination_point_id
    )


@router.get(
    "/fees",
    response_model=list[FeeRuleSummary],
    dependencies=[Depends(require_roles("admin", "agent", "client"))],
)
async def list_active_fees(session: DatabaseSession) -> list[FeeRuleSummary]:
    rules = await session.scalars(
        select(FeeRule)
        .where(FeeRule.active.is_(True))
        .order_by(FeeRule.source_country, FeeRule.destination_country)
    )
    return [serialize_fee_rule(rule) for rule in rules]


@router.get(
    "/agent/points",
    response_model=AgentPointsResponse,
    dependencies=[Depends(require_roles("agent"))],
)
async def list_agent_points(
    user: CurrentUser,
    session: DatabaseSession,
) -> AgentPointsResponse:
    assigned_points = list(
        await session.scalars(
            select(PointOfSale)
            .join(PointAgent, PointAgent.point_id == PointOfSale.id)
            .where(
                PointAgent.agent_id == user.id,
                PointAgent.ended_at.is_(None),
                PointOfSale.active.is_(True),
            )
            .order_by(PointOfSale.country_code, PointOfSale.city, PointOfSale.name)
        )
    )
    destination_countries = {
        "TD" if point.country_code == "SN" else "SN"
        for point in assigned_points
    }
    destinations = list(
        await session.scalars(
            select(PointOfSale)
            .where(
                PointOfSale.active.is_(True),
                PointOfSale.country_code.in_(destination_countries),
            )
            .order_by(PointOfSale.country_code, PointOfSale.city, PointOfSale.name)
        )
    )
    return AgentPointsResponse(
        assigned_points=[PointSummary.model_validate(point) for point in assigned_points],
        available_destinations=[PointSummary.model_validate(point) for point in destinations],
    )


@router.get(
    "/agent/operations",
    response_model=OperationsResponse,
    dependencies=[Depends(require_roles("agent"))],
)
async def list_agent_operations(
    user: CurrentUser,
    session: DatabaseSession,
) -> OperationsResponse:
    assigned_point_ids = select(PointAgent.point_id).where(
        PointAgent.agent_id == user.id,
        PointAgent.ended_at.is_(None),
    )
    operations = await session.scalars(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(
            or_(
                Operation.source_point_id.in_(assigned_point_ids),
                Operation.destination_point_id.in_(assigned_point_ids),
            )
        )
        .order_by(Operation.created_at.desc())
        .limit(200)
    )
    return OperationsResponse(items=[serialize_operation(item) for item in operations])


@router.get(
    "/agent/operations/history",
    response_model=AgentOperationsResponse,
    dependencies=[Depends(require_roles("agent"))],
)
async def list_agent_operation_history(
    user: CurrentUser,
    session: DatabaseSession,
    status_filter: Literal["awaiting_payout", "paid", "cancelled"] | None = Query(
        default=None,
        alias="status",
    ),
    search: str | None = Query(default=None, min_length=1, max_length=100),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AgentOperationsResponse:
    assigned_point_ids = select(PointAgent.point_id).where(
        PointAgent.agent_id == user.id,
        PointAgent.ended_at.is_(None),
    )
    filters = [
        or_(
            Operation.source_point_id.in_(assigned_point_ids),
            Operation.destination_point_id.in_(assigned_point_ids),
        )
    ]
    if status_filter == "cancelled":
        filters.append(
            Operation.status.in_(
                ["cancelled", "cancelled_pending_refund", "cancelled_refunded"]
            )
        )
    elif status_filter is not None:
        filters.append(Operation.status == status_filter)

    normalized_search = search.strip() if search else ""
    if normalized_search:
        pattern = f"%{normalized_search}%"
        point_match = or_(PointOfSale.name.ilike(pattern), PointOfSale.city.ilike(pattern))
        filters.append(
            or_(
                Operation.receipt_number.ilike(pattern),
                Operation.sender_name.ilike(pattern),
                Operation.sender_phone.ilike(pattern),
                Operation.recipient_name.ilike(pattern),
                Operation.recipient_phone.ilike(pattern),
                Operation.payout_reference.ilike(pattern),
                Operation.source_point.has(point_match),
                Operation.destination_point.has(point_match),
            )
        )

    total = await session.scalar(select(func.count(Operation.id)).where(*filters))
    operations = await session.scalars(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(*filters)
        .order_by(Operation.created_at.desc(), Operation.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return AgentOperationsResponse(
        items=[serialize_operation(item) for item in operations],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


@router.post(
    "/agent/operations",
    response_model=OperationSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def create_cash_deposit(
    payload: OperationCreateRequest,
    user: CurrentUser,
    session: DatabaseSession,
    idempotency_key: UUID = Header(alias="Idempotency-Key"),
) -> OperationSummary:
    existing = await session.scalar(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(
            Operation.recorded_by == user.id,
            Operation.request_key == idempotency_key,
        )
    )
    if existing is not None:
        if not request_matches_operation(payload, existing):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cette clé de requête a déjà été utilisée pour un autre transfert.",
            )
        return serialize_operation(existing)

    source_point = await session.scalar(
        select(PointOfSale).where(
            PointOfSale.id == payload.source_point_id,
            PointOfSale.active.is_(True),
        )
    )
    destination_point = await session.scalar(
        select(PointOfSale).where(
            PointOfSale.id == payload.destination_point_id,
            PointOfSale.active.is_(True),
        )
    )
    if source_point is None or destination_point is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Point de départ ou d’arrivée introuvable.",
        )
    if source_point.country_code == destination_point.country_code:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le transfert doit relier le Sénégal et le Tchad.",
        )

    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.point_id == source_point.id,
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vous n’êtes pas affecté au point de départ.",
        )

    fee_rule = await session.scalar(
        select(FeeRule).where(
            FeeRule.source_country == source_point.country_code,
            FeeRule.destination_country == destination_point.country_code,
            FeeRule.active.is_(True),
        )
    )
    if fee_rule is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Les frais de ce trajet ne sont pas configurés.",
        )
    exchange_rate = Decimal("1")

    try:
        fee_amount, payout_fee_amount, amount_to_receive = calculate_payout_amounts(
            payload.amount_sent,
            fee_rule.fee_rate,
            exchange_rate,
            payload.sender_pays_fee,
            "cash",
        )
    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(error),
        ) from error

    now = datetime.now(timezone.utc)
    receipt_number = f"TT-{uuid4().hex[:20].upper()}"
    operation = Operation(
        id=uuid4(),
        receipt_number=receipt_number,
        sender_name=payload.sender_name,
        sender_phone=payload.sender_phone,
        recipient_name=payload.recipient_name,
        recipient_phone=payload.recipient_phone,
        source_country=source_point.country_code,
        destination_country=destination_point.country_code,
        source_currency=COUNTRY_CURRENCIES[source_point.country_code],
        destination_currency=COUNTRY_CURRENCIES[destination_point.country_code],
        amount_sent=payload.amount_sent,
        fee_rate=fee_rule.fee_rate,
        exchange_rate=exchange_rate,
        fee_amount=fee_amount,
        amount_to_receive=amount_to_receive,
        sender_pays_fee=payload.sender_pays_fee,
        payout_fee_amount=payout_fee_amount,
        source_point=source_point,
        destination_point=destination_point,
        recorder=user,
        recorded_by=user.id,
        request_key=idempotency_key,
        status="awaiting_payout",
        created_at=now,
    )
    operation.receipt = Receipt(
        id=uuid4(),
        receipt_number=receipt_number,
        qr_reference=secrets.token_urlsafe(24),
        issued_at=now,
    )
    operation.events.append(
        OperationEvent(
            id=uuid4(),
            actor=user,
            actor_id=user.id,
            event_type="deposit_recorded",
            created_at=now,
        )
    )
    session.add(operation)
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le transfert n’a pas pu être enregistré; réessaie avec la même clé de requête.",
        ) from error

    return serialize_operation(operation)


@router.post(
    "/agent/operations/{operation_id}/refund",
    response_model=OperationSummary,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def confirm_operation_refund(
    operation_id: UUID,
    confirmation: RefundConfirmation,
    user: CurrentUser,
    session: DatabaseSession,
) -> OperationSummary:
    if not confirmation.refund_confirmed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Confirmez la remise physique du remboursement au client.",
        )

    operation = await session.scalar(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(Operation.id == operation_id)
        .with_for_update()
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transfert introuvable.",
        )
    if operation.status != "cancelled_pending_refund":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ce transfert n’attend pas de remboursement.",
        )

    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.point_id == operation.source_point_id,
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vous n’êtes pas affecté au point de dépôt.",
        )
    if operation.refund_amount != confirmation.amount:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le montant doit correspondre au montant encaissé lors du dépôt.",
        )

    now = datetime.now(timezone.utc)
    operation.status = "cancelled_refunded"
    operation.refunded_by = user.id
    operation.refund_agent = user
    operation.refunded_at = now
    session.add(
        OperationEvent(
            id=uuid4(),
            operation_id=operation.id,
            actor_id=user.id,
            event_type="refund_confirmed",
            reason=f"Remboursement physique confirmé: {confirmation.amount} {operation.source_currency}.",
            created_at=now,
        )
    )
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="operation_refunded",
            entity_type="operation",
            entity_id=operation.id,
            details={
                "amount": str(confirmation.amount),
                "currency": operation.source_currency,
                "source_point_id": str(operation.source_point_id),
            },
            created_at=now,
        )
    )
    await session.commit()
    return serialize_operation(operation)


@router.post(
    "/agent/operations/scan",
    response_model=OperationSummary,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def find_operation_by_qr(
    payload: OperationQrScanRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> OperationSummary:
    assigned_destination_points = select(PointAgent.point_id).where(
        PointAgent.agent_id == user.id,
        PointAgent.ended_at.is_(None),
    )
    operation = await session.scalar(
        select(Operation)
        .join(Receipt, Receipt.operation_id == Operation.id)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(
            or_(
                Receipt.qr_reference == payload.reference,
                Receipt.receipt_number == payload.reference,
            ),
            Operation.destination_point_id.in_(assigned_destination_points),
        )
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="QR introuvable pour un point auquel vous êtes affecté.",
        )
    return serialize_operation(operation)


@router.get(
    "/agent/operations/{operation_id}/receipt",
    response_model=OperationReceiptSummary,
    dependencies=[Depends(require_roles("agent"))],
)
async def get_agent_operation_receipt(
    operation_id: UUID,
    user: CurrentUser,
    session: DatabaseSession,
) -> OperationReceiptSummary:
    assigned_point_ids = select(PointAgent.point_id).where(
        PointAgent.agent_id == user.id,
        PointAgent.ended_at.is_(None),
    )
    operation = await session.scalar(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(
            Operation.id == operation_id,
            or_(
                Operation.recorded_by == user.id,
                Operation.paid_by == user.id,
                Operation.source_point_id.in_(assigned_point_ids),
                Operation.destination_point_id.in_(assigned_point_ids),
            ),
        )
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reçu introuvable pour un transfert auquel vous êtes autorisé.",
        )
    return serialize_operation_receipt(operation)


@router.post(
    "/agent/operations/{operation_id}/payout",
    response_model=OperationSummary,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def confirm_operation_payout(
    operation_id: UUID,
    confirmation: PayoutConfirmation,
    user: CurrentUser,
    session: DatabaseSession,
) -> OperationSummary:
    if not confirmation.identity_and_payout_confirmed:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Confirme la vérification d’identité et l’envoi ou la remise des fonds.",
        )

    operation = await session.scalar(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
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
            detail="Ce transfert n’est plus en attente de paiement.",
        )

    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.point_id == operation.destination_point_id,
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vous n’êtes pas affecté au point d’arrivée.",
        )

    if confirmation.payout_method == "wave" and (
        operation.source_country != "TD" or operation.destination_country != "SN"
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le paiement Wave est disponible uniquement pour les transferts Tchad → Sénégal.",
        )
    if operation.exchange_rate is None:
        if confirmation.payout_method == "wave":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Le taux de change historique ne permet pas de calculer les frais Wave.",
            )
        fee_amount = operation.fee_amount
        payout_fee_amount = Decimal("0")
        amount_to_receive = operation.amount_to_receive
    else:
        try:
            fee_amount, payout_fee_amount, amount_to_receive = calculate_payout_amounts(
                operation.amount_sent,
                operation.fee_rate,
                operation.exchange_rate,
                operation.sender_pays_fee,
                confirmation.payout_method,
                WAVE_PAYOUT_FEE_RATE
                if confirmation.payout_method == "wave"
                else Decimal("0"),
            )
        except ValueError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(error),
            ) from error

    operation.fee_amount = fee_amount
    operation.payout_fee_amount = payout_fee_amount
    operation.amount_to_receive = amount_to_receive
    operation.payout_method = confirmation.payout_method
    operation.payout_reference = confirmation.payout_reference
    operation.status = "paid"
    operation.paid_by = user.id
    paid_at = datetime.now(timezone.utc)
    operation.paid_at = paid_at
    session.add(
        OperationEvent(
            id=uuid4(),
            operation_id=operation.id,
            actor_id=user.id,
            event_type="payout_confirmed",
            reason=(
                "Vérification visuelle de l’identité et remise confirmées; "
                f"Mode: {confirmation.payout_method}; "
                f"référence: {confirmation.payout_reference or 'non applicable'}; "
                f"frais de retrait: {payout_fee_amount} {operation.destination_currency}"
            ),
            created_at=paid_at,
        )
    )
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="identity_visually_verified",
            entity_type="operation",
            entity_id=operation.id,
            details={
                "identity_visually_verified": True,
                "payout_method": confirmation.payout_method,
                "payout_reference": confirmation.payout_reference,
            },
            created_at=paid_at,
        )
    )
    await session.commit()
    return serialize_operation(operation)


@router.get(
    "/client/transfers",
    response_model=ClientOperationsResponse,
    dependencies=[Depends(require_roles("client"))],
)
async def list_client_transfers(
    user: CurrentUser,
    session: DatabaseSession,
) -> ClientOperationsResponse:
    operations = await session.scalars(
        select(Operation)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
            selectinload(Operation.refund_agent),
        )
        .where(
            or_(
                Operation.sender_phone == user.phone,
                Operation.recipient_phone == user.phone,
            )
        )
        .order_by(Operation.created_at.desc(), Operation.id.desc())
        .limit(200)
    )
    return ClientOperationsResponse(
        items=[
            ClientOperationSummary(
                **serialize_operation(operation).model_dump(),
                direction="sent" if operation.sender_phone == user.phone else "received",
            )
            for operation in operations
        ]
    )


@router.get(
    "/client/transfers/{operation_id}/receipt",
    response_model=OperationReceiptSummary,
    dependencies=[Depends(require_roles("client"))],
)
async def get_client_payment_receipt(
    operation_id: UUID,
    user: CurrentUser,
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
        .where(
            Operation.id == operation_id,
            or_(
                Operation.sender_phone == user.phone,
                Operation.recipient_phone == user.phone,
            ),
        )
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reçu introuvable.",
        )
    return serialize_operation_receipt(operation)
