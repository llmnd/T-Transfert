import secrets
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from sqlalchemy import Date, case, cast, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..auth_schemas import AuthResponse, RecipientInviteAccountRequest, UserSummary
from ..database import DatabaseSession
from ..cash_controls import (
    cash_session_adjustment_total,
    cash_session_balance,
    cash_session_options,
    cash_session_totals,
    cash_sessions_totals,
    serialize_cash_session,
)
from ..models import (
    AuditEvent,
    CashSession,
    CashSessionAdjustment,
    FeeRule,
    Operation,
    OperationEvent,
    PointAgent,
    PointOfSale,
    Receipt,
    Role,
    User,
)
from ..operations_schemas import (
    AgentOperationsResponse,
    AgentDashboardSummary,
    AgentPointsResponse,
    AdminDashboardDay,
    AgentOperationSummary,
    ClientOperationSummary,
    ClientOperationsResponse,
    ClientTransferTimelineEvent,
    CashSessionCloseRequest,
    CashSessionOpenRequest,
    CashSessionPreview,
    CashSessionReplenishmentRequest,
    CashSessionSummary,
    CashSessionStatusResponse,
    FeeRuleSummary,
    OperationCreateRequest,
    OperationQrScanRequest,
    OperationReceiptSummary,
    RecipientInviteSummary,
    RefundConfirmation,
    OperationSummary,
    OperationsResponse,
    PayoutConfirmation,
    PointSummary,
)
from ..security import (
    CurrentUser,
    hash_password,
    require_csrf,
    require_roles,
    set_auth_cookies,
    verify_request_origin,
)
from ..transfer_pricing import calculate_payout_amounts

router = APIRouter(prefix="/api")
COUNTRY_CURRENCIES = {"SN": "XOF", "TD": "XAF"}
WAVE_PAYOUT_FEE_RATE = Decimal("0.01")
CASH_CURRENCIES = {"SN": "XOF", "TD": "XAF"}
CANCELLED_STATUSES = ("cancelled", "cancelled_pending_refund", "cancelled_refunded")


@router.get(
    "/agent/cash-sessions",
    response_model=CashSessionStatusResponse,
    dependencies=[Depends(require_roles("agent"))],
)
async def get_agent_cash_sessions(
    point_id: UUID,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashSessionStatusResponse:
    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.point_id == point_id,
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is None:
        active = await session.scalar(
            select(CashSession)
            .options(*cash_session_options())
            .where(
                CashSession.point_id == point_id,
                CashSession.opened_by == user.id,
                CashSession.closed_at.is_(None),
            )
        )
        if active is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Vous n’êtes pas affecté à ce point de vente.",
            )
        totals = await cash_session_totals(session, active)
        return CashSessionStatusResponse(
            active_session=await serialize_cash_session(session, active, totals),
            last_closed_session=None,
            history=[],
        )
    active = await session.scalar(
        select(CashSession)
        .options(*cash_session_options())
        .where(CashSession.point_id == point_id, CashSession.closed_at.is_(None))
    )
    last_closed = await session.scalar(
        select(CashSession)
        .options(*cash_session_options())
        .where(CashSession.point_id == point_id, CashSession.closed_at.is_not(None))
        .order_by(CashSession.closed_at.desc())
        .limit(1)
    )
    history = await session.scalars(
        select(CashSession)
        .options(*cash_session_options())
        .where(CashSession.point_id == point_id)
        .order_by(CashSession.opened_at.desc())
        .limit(20)
    )
    history_items = list(history)
    sessions_by_id = {
        cash_session.id: cash_session
        for cash_session in [active, last_closed, *history_items]
        if cash_session is not None
    }
    session_totals = await cash_sessions_totals(session, list(sessions_by_id.values()))
    return CashSessionStatusResponse(
        active_session=(
            await serialize_cash_session(session, active, session_totals[active.id])
            if active is not None
            else None
        ),
        last_closed_session=(
            await serialize_cash_session(
                session,
                last_closed,
                session_totals[last_closed.id],
            )
            if last_closed is not None
            else None
        ),
        history=[
            await serialize_cash_session(
                session,
                cash_session,
                session_totals[cash_session.id],
            )
            for cash_session in history_items
        ],
    )


@router.get(
    "/agent/cash-sessions/opened-by-me",
    response_model=list[CashSessionSummary],
    dependencies=[Depends(require_roles("agent"))],
)
async def get_agent_opened_cash_sessions(
    user: CurrentUser,
    session: DatabaseSession,
) -> list[CashSessionSummary]:
    result = await session.scalars(
        select(CashSession)
        .options(*cash_session_options())
        .where(
            CashSession.opened_by == user.id,
            CashSession.closed_at.is_(None),
        )
        .order_by(CashSession.opened_at.desc())
    )
    cash_sessions = list(result)
    totals = await cash_sessions_totals(session, cash_sessions)
    return [
        await serialize_cash_session(session, cash_session, totals[cash_session.id])
        for cash_session in cash_sessions
    ]


@router.post(
    "/agent/cash-sessions/open",
    response_model=CashSessionSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def open_agent_cash_session(
    payload: CashSessionOpenRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashSessionSummary:
    await session.scalar(
        select(User.id).where(User.id == user.id).with_for_update()
    )
    point = await session.scalar(
        select(PointOfSale)
        .join(PointAgent, PointAgent.point_id == PointOfSale.id)
        .where(
            PointOfSale.id == payload.point_id,
            PointOfSale.active.is_(True),
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
        .with_for_update(of=PointOfSale)
    )
    if point is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Vous n’êtes pas affecté à un point de vente actif.",
        )
    existing_session = await session.scalar(
        select(CashSession.id).where(
            CashSession.opened_by == user.id,
            CashSession.closed_at.is_(None),
        )
    )
    if existing_session is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Clôturez votre session de caisse précédente avant d’en ouvrir une "
                "nouvelle."
            ),
        )
    active = await session.scalar(
        select(CashSession).where(
            CashSession.point_id == point.id,
            CashSession.closed_at.is_(None),
        )
    )
    if active is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Une session de caisse est déjà ouverte pour ce point.",
        )
    previous = await session.scalar(
        select(CashSession)
        .where(
            CashSession.point_id == point.id,
            CashSession.closed_at.is_not(None),
        )
        .order_by(CashSession.closed_at.desc())
        .limit(1)
    )
    expected_balance = previous.counted_balance if previous is not None else None
    opening_variance = (
        payload.opening_balance - expected_balance
        if expected_balance is not None
        else Decimal("0")
    )
    cash_session = CashSession(
        point_id=point.id,
        point=point,
        currency=CASH_CURRENCIES[point.country_code],
        opened_by=user.id,
        opener=user,
        opened_at=datetime.now(timezone.utc),
        opening_balance=payload.opening_balance,
        opening_expected_balance=expected_balance,
        opening_variance=opening_variance,
        closer=None,
        adjustments=[],
    )
    session.add(cash_session)
    try:
        await session.flush()
        session.add(
            AuditEvent(
                actor_id=user.id,
                action="cash_session_opened",
                entity_type="cash_session",
                entity_id=cash_session.id,
                details={
                    "point_id": str(point.id),
                    "currency": cash_session.currency,
                    "opening_balance": str(payload.opening_balance),
                    "expected_balance": (
                        str(expected_balance) if expected_balance is not None else None
                    ),
                    "opening_variance": str(opening_variance),
                },
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Une autre session de caisse a été ouverte simultanément pour ce point.",
        ) from error
    return await serialize_cash_session(session, cash_session)


@router.get(
    "/agent/cash-sessions/{cash_session_id}/preview",
    response_model=CashSessionPreview,
    dependencies=[Depends(require_roles("agent"))],
)
async def preview_agent_cash_session(
    cash_session_id: UUID,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashSessionPreview:
    cash_session = await session.scalar(
        select(CashSession)
        .options(selectinload(CashSession.adjustments))
        .where(
            CashSession.id == cash_session_id,
            CashSession.opened_by == user.id,
            CashSession.closed_at.is_(None),
        )
    )
    if cash_session is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Aucune session de caisse ouverte ne vous appartient.",
        )
    deposits, payouts = await cash_session_totals(session, cash_session)
    adjustment_total = sum(
        (
            adjustment.amount if adjustment.direction == "in" else -adjustment.amount
            for adjustment in cash_session.adjustments
        ),
        Decimal("0"),
    )
    wave_payouts = await session.scalar(
        select(func.coalesce(func.sum(Operation.amount_to_receive), Decimal("0"))).where(
            Operation.destination_point_id == cash_session.point_id,
            Operation.status == "paid",
            Operation.payout_method == "wave",
            Operation.paid_at >= cash_session.opened_at,
            Operation.paid_at <= datetime.now(timezone.utc),
        )
    )
    return CashSessionPreview(
        cash_deposits=deposits,
        cash_payouts=payouts,
        wave_payouts=wave_payouts or Decimal("0"),
        adjustment_total=adjustment_total,
        theoretical_balance=(
            cash_session.opening_balance + deposits - payouts + adjustment_total
        ),
        currency=cash_session.currency,
    )


@router.post(
    "/agent/cash-sessions/{cash_session_id}/replenishments",
    response_model=CashSessionSummary,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def replenish_agent_cash_session(
    cash_session_id: UUID,
    payload: CashSessionReplenishmentRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashSessionSummary:
    cash_session = await session.scalar(
        select(CashSession)
        .options(*cash_session_options())
        .where(
            CashSession.id == cash_session_id,
            CashSession.closed_at.is_(None),
            CashSession.point_id.in_(
                select(PointAgent.point_id).where(
                    PointAgent.agent_id == user.id,
                    PointAgent.ended_at.is_(None),
                )
            ),
        )
        .with_for_update()
    )
    if cash_session is None or cash_session.opened_by != user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Seul l’agent qui a ouvert une session encore ouverte et reste affecté "
                "au point peut l’approvisionner."
            ),
        )

    now = datetime.now(timezone.utc)
    adjustment = CashSessionAdjustment(
        id=uuid4(),
        cash_session_id=cash_session.id,
        direction="in",
        amount=payload.amount,
        reason=payload.reason,
        recorded_by=user.id,
        created_at=now,
    )
    cash_session.adjustments.append(adjustment)
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="cash_session_replenished",
            entity_type="cash_session",
            entity_id=cash_session.id,
            details={
                "point_id": str(cash_session.point_id),
                "currency": cash_session.currency,
                "amount": str(payload.amount),
                "reason": payload.reason,
            },
            created_at=now,
        )
    )
    await session.commit()
    return await serialize_cash_session(session, cash_session)


@router.post(
    "/agent/cash-sessions/{cash_session_id}/close",
    response_model=CashSessionSummary,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def close_agent_cash_session(
    cash_session_id: UUID,
    payload: CashSessionCloseRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> CashSessionSummary:
    cash_session = await session.scalar(
        select(CashSession)
        .options(*cash_session_options())
        .where(
            CashSession.id == cash_session_id,
            CashSession.opened_by == user.id,
            CashSession.closed_at.is_(None),
        )
        .with_for_update()
    )
    if cash_session is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette session est déjà clôturée ou appartient à un autre agent.",
        )
    deposits, payouts = await cash_session_totals(session, cash_session)
    adjustment_total = cash_session_adjustment_total(cash_session) + sum(
        (
            adjustment.amount if adjustment.direction == "in" else -adjustment.amount
            for adjustment in payload.adjustments
        ),
        Decimal("0"),
    )
    theoretical_balance = (
        cash_session.opening_balance + deposits - payouts + adjustment_total
    )
    now = datetime.now(timezone.utc)
    cash_session.closed_by = user.id
    cash_session.closer = user
    cash_session.closed_at = now
    cash_session.adjustment_total = adjustment_total
    cash_session.theoretical_balance = theoretical_balance
    cash_session.counted_balance = payload.counted_balance
    cash_session.variance = payload.counted_balance - theoretical_balance
    try:
        await session.flush()
        cash_session.adjustments.extend(
            [
                CashSessionAdjustment(
                    id=uuid4(),
                    cash_session_id=cash_session.id,
                    direction=adjustment.direction,
                    amount=adjustment.amount,
                    reason=adjustment.reason,
                    recorded_by=user.id,
                    created_at=now,
                )
                for adjustment in payload.adjustments
            ]
        )
        session.add(
            AuditEvent(
                actor_id=user.id,
                action="cash_session_closed",
                entity_type="cash_session",
                entity_id=cash_session.id,
                details={
                    "point_id": str(cash_session.point_id),
                    "currency": cash_session.currency,
                    "cash_deposits": str(deposits),
                    "cash_payouts": str(payouts),
                    "theoretical_balance": str(theoretical_balance),
                    "counted_balance": str(payload.counted_balance),
                    "variance": str(cash_session.variance),
                    "adjustment_count": len(payload.adjustments),
                    "adjustments": [
                        {
                            "direction": adjustment.direction,
                            "amount": str(adjustment.amount),
                            "reason": adjustment.reason,
                        }
                        for adjustment in payload.adjustments
                    ],
                },
                created_at=now,
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La fermeture de cette session de caisse a échoué.",
        ) from error
    return await serialize_cash_session(session, cash_session, (deposits, payouts))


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


def serialize_agent_operation(
    operation: Operation,
    *,
    qr_verified: bool = False,
) -> AgentOperationSummary:
    serialized_operation = serialize_operation(operation).model_dump()
    serialized_operation["qr_reference"] = None
    return AgentOperationSummary(
        **serialized_operation,
        recipient_phone=operation.recipient_phone,
        qr_verified=qr_verified,
    )


def serialize_recipient_invite(operation: Operation) -> RecipientInviteSummary:
    is_pending = operation.status == "awaiting_payout"
    return RecipientInviteSummary(
        receipt_number=operation.receipt_number,
        sender_name=operation.sender_name,
        recipient_name=operation.recipient_name,
        recipient_phone=operation.recipient_phone,
        created_at=operation.created_at,
        amount_sent=operation.amount_sent,
        source_currency=operation.source_currency,
        fee_percent=operation.fee_rate * Decimal("100"),
        fee_amount=operation.fee_amount,
        sender_pays_fee=operation.sender_pays_fee,
        source_point_name=operation.source_point.name,
        source_city=operation.source_point.city,
        amount_to_receive=operation.amount_to_receive,
        destination_currency=operation.destination_currency,
        destination_point_name=operation.destination_point.name,
        destination_city=operation.destination_point.city,
        status=operation.status,
        qr_reference=(
            operation.receipt.qr_reference
            if is_pending and operation.receipt
            else None
        ),
        paid_at=operation.paid_at,
        payout_method=operation.payout_method,
        payout_reference=operation.payout_reference,
    )


@router.get(
    "/public/invites/{reference}",
    response_model=RecipientInviteSummary,
)
async def get_recipient_invite(
    reference: str,
    response: Response,
    session: DatabaseSession,
) -> RecipientInviteSummary:
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    if not 20 <= len(reference) <= 100:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation introuvable.",
        )

    operation = await session.scalar(
        select(Operation)
        .join(Receipt, Receipt.operation_id == Operation.id)
        .options(
            selectinload(Operation.source_point),
            selectinload(Operation.destination_point),
            selectinload(Operation.receipt),
        )
        .where(Receipt.qr_reference == reference)
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation introuvable.",
        )
    return serialize_recipient_invite(operation)


@router.post(
    "/public/invites/{reference}/account",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_request_origin)],
)
async def create_recipient_invite_account(
    reference: str,
    payload: RecipientInviteAccountRequest,
    response: Response,
    session: DatabaseSession,
) -> AuthResponse:
    if not 20 <= len(reference) <= 100:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation introuvable.",
        )

    operation = await session.scalar(
        select(Operation)
        .join(Receipt, Receipt.operation_id == Operation.id)
        .options(selectinload(Operation.receipt))
        .where(Receipt.qr_reference == reference)
        .with_for_update()
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitation introuvable.",
        )
    if operation.status != "awaiting_payout" or not operation.recipient_phone:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La création de compte n’est plus disponible pour cette invitation.",
        )

    existing_user = await session.scalar(
        select(User).where(User.phone == operation.recipient_phone)
    )
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte utilise déjà ce numéro. Connectez-vous plutôt.",
        )

    role = await session.scalar(select(Role).where(Role.name == "client"))
    if role is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le rôle client n’est pas configuré.",
        )

    user = User(
        full_name=payload.full_name,
        phone=operation.recipient_phone,
        password_hash=hash_password(payload.password),
        role=role,
        status="active",
    )
    session.add(user)
    try:
        await session.flush()
        session.add(
            AuditEvent(
                actor_id=user.id,
                action="account_created",
                entity_type="user",
                entity_id=user.id,
                details={
                    "full_name": user.full_name,
                    "phone": user.phone,
                    "role": "client",
                    "reason": "Création depuis une invitation de transfert.",
                },
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte utilise déjà ce numéro. Connectez-vous plutôt.",
        ) from error

    csrf_token = set_auth_cookies(response, user.id)
    return AuthResponse(
        user=UserSummary(
            id=user.id,
            full_name=user.full_name,
            phone=user.phone,
            role="client",
        ),
        csrf_token=csrf_token,
    )


async def require_active_cash_session(
    session: DatabaseSession,
    point_id: UUID,
    user: CurrentUser,
) -> CashSession:
    cash_session = await session.scalar(
        select(CashSession)
        .options(selectinload(CashSession.adjustments))
        .where(CashSession.point_id == point_id, CashSession.closed_at.is_(None))
        .with_for_update()
    )
    if cash_session is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ouvrez une session de caisse pour ce point avant cette opération.",
        )
    if cash_session.opened_by != user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La caisse est ouverte par un autre agent. Celui-ci doit la clôturer avant le relais.",
        )
    return cash_session


def cash_shortage_detail(balance: Decimal, required: Decimal, currency: str) -> str:
    return (
        f"Fonds de caisse insuffisants : {balance:.2f} {currency} disponibles, "
        f"{required:.2f} {currency} requis. Approvisionnez la caisse avant de confirmer."
    )


def serialize_operation_receipt(operation: Operation) -> OperationReceiptSummary:
    return OperationReceiptSummary(
        **serialize_operation(operation).model_dump(),
        sender_phone=operation.sender_phone,
        recipient_phone=operation.recipient_phone,
        recipient_signature_data_url=(
            operation.receipt.recipient_signature_data_url
            if operation.receipt
            else None
        ),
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
    return OperationsResponse(items=[serialize_agent_operation(item) for item in operations])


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
    deposit_cash_session = await require_active_cash_session(
        session,
        source_point.id,
        user,
    )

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
        deposit_cash_session_id=deposit_cash_session.id,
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
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="deposit_recorded",
            entity_type="operation",
            entity_id=operation.id,
            details={
                "receipt_number": receipt_number,
                "amount_sent": str(payload.amount_sent),
                "source_currency": operation.source_currency,
                "amount_to_receive": str(amount_to_receive),
                "destination_currency": operation.destination_currency,
                "source_point_id": str(source_point.id),
                "destination_point_id": str(destination_point.id),
            },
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
    refund_cash_session = await require_active_cash_session(
        session,
        operation.source_point_id,
        user,
    )
    cash_balance = await cash_session_balance(session, refund_cash_session)
    if confirmation.amount > cash_balance:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=cash_shortage_detail(
                cash_balance,
                confirmation.amount,
                operation.source_currency,
            ),
        )

    now = datetime.now(timezone.utc)
    operation.status = "cancelled_refunded"
    operation.refunded_by = user.id
    operation.refund_agent = user
    operation.refunded_at = now
    operation.refund_cash_session_id = refund_cash_session.id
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
                "reason": "Remboursement physique confirmé après annulation.",
            },
            created_at=now,
        )
    )
    await session.commit()
    return serialize_operation(operation)


@router.post(
    "/agent/operations/scan",
    response_model=AgentOperationSummary,
    dependencies=[Depends(require_roles("agent")), Depends(require_csrf)],
)
async def find_operation_by_qr(
    payload: OperationQrScanRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> AgentOperationSummary:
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
    qr_verified = bool(
        operation.receipt
        and secrets.compare_digest(payload.reference, operation.receipt.qr_reference)
    )
    return serialize_agent_operation(operation, qr_verified=qr_verified)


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
    assigned_point_id = await session.scalar(
        select(PointAgent.point_id).where(
            PointAgent.agent_id == user.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assigned_point_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reçu introuvable pour un transfert auquel vous êtes autorisé.",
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
                Operation.source_point_id == assigned_point_id,
                Operation.destination_point_id == assigned_point_id,
            ),
        )
    )
    if operation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Reçu introuvable pour un transfert auquel vous êtes autorisé.",
        )
    receipt = serialize_operation_receipt(operation)
    if operation.destination_point_id == assigned_point_id:
        receipt.qr_reference = None
    return receipt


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

    if confirmation.payout_method == "cash" and (
        operation.receipt is None
        or confirmation.qr_reference is None
        or not secrets.compare_digest(
            confirmation.qr_reference,
            operation.receipt.qr_reference,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le QR scanné ne correspond pas à ce transfert. Scannez le QR présenté par le bénéficiaire.",
        )

    if confirmation.payout_method == "wave" and (
        operation.source_country != "TD" or operation.destination_country != "SN"
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le paiement Wave est disponible uniquement pour les transferts Tchad → Sénégal.",
        )
    payout_cash_session = None
    if confirmation.payout_method == "cash":
        payout_cash_session = await require_active_cash_session(
            session,
            operation.destination_point_id,
            user,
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

    if payout_cash_session is not None:
        cash_balance = await cash_session_balance(session, payout_cash_session)
        if amount_to_receive > cash_balance:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=cash_shortage_detail(
                    cash_balance,
                    amount_to_receive,
                    operation.destination_currency,
                ),
            )

    operation.fee_amount = fee_amount
    operation.payout_fee_amount = payout_fee_amount
    operation.amount_to_receive = amount_to_receive
    operation.payout_method = confirmation.payout_method
    operation.payout_reference = confirmation.payout_reference
    if confirmation.payout_method == "cash" and operation.receipt is not None:
        operation.receipt.recipient_signature_data_url = (
            confirmation.recipient_signature_data_url
        )
    operation.status = "paid"
    operation.paid_by = user.id
    operation.payout_cash_session_id = (
        payout_cash_session.id if payout_cash_session is not None else None
    )
    paid_at = datetime.now(timezone.utc)
    operation.paid_at = paid_at
    session.add(
        OperationEvent(
            id=uuid4(),
            operation_id=operation.id,
            actor_id=user.id,
            event_type="payout_confirmed",
            reason=(
                "Pièce d’identité vérifiée, signature du bénéficiaire recueillie et remise confirmées; "
                f"Mode: {confirmation.payout_method}; "
                f"QR vérifié: {'oui' if confirmation.payout_method == 'cash' else 'non applicable'}; "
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
                "qr_reference_verified": confirmation.payout_method == "cash",
                "recipient_signature_recorded": confirmation.payout_method == "cash",
                "payout_method": confirmation.payout_method,
                "payout_reference": confirmation.payout_reference,
                "amount_paid": str(amount_to_receive),
                "currency": operation.destination_currency,
                "destination_point_id": str(operation.destination_point_id),
                "reason": "Identité vérifiée et fonds remis au bénéficiaire.",
            },
            created_at=paid_at,
        )
    )
    await session.commit()
    serialized_operation = serialize_operation(operation)
    serialized_operation.qr_reference = None
    return serialized_operation


@router.get(
    "/client/transfers",
    response_model=ClientOperationsResponse,
    dependencies=[Depends(require_roles("client"))],
)
async def list_client_transfers(
    user: CurrentUser,
    session: DatabaseSession,
    search: str | None = Query(default=None, min_length=1, max_length=100),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> ClientOperationsResponse:
    filters = [
        or_(
            Operation.sender_phone == user.phone,
            Operation.recipient_phone == user.phone,
        )
    ]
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
                Operation.source_point.has(point_match),
                Operation.destination_point.has(point_match),
                Operation.status.ilike(pattern),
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
            selectinload(Operation.events),
        )
        .where(*filters)
        .order_by(Operation.created_at.desc(), Operation.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return ClientOperationsResponse(
        items=[
            ClientOperationSummary(
                **serialize_operation(operation).model_dump(),
                direction="sent" if operation.sender_phone == user.phone else "received",
                timeline=[
                    ClientTransferTimelineEvent(
                        event_type=event.event_type,
                        created_at=event.created_at,
                    )
                    for event in sorted(operation.events, key=lambda item: item.created_at)
                ],
            )
            for operation in operations
        ],
        total=total or 0,
        limit=limit,
        offset=offset,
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
