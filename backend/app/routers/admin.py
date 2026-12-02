from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import Date, case, cast, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..auth_schemas import UserSummary
from ..database import DatabaseSession
from ..models import FeeRule, Operation, OperationEvent, PointAgent, PointOfSale, Role, User
from ..operations_schemas import (
    AdminDashboardDay,
    AdminDashboardSummary,
    AdminOperationActorSummary,
    AdminOperationEventSummary,
    AdminOperationSummary,
    AdminOperationsResponse,
    AgentAssignmentRequest,
    AgentAssignmentSummary,
    OperationReceiptSummary,
    FeeRuleRequest,
    FeeRuleSummary,
    PointCreateRequest,
    PointSummary,
)
from ..security import require_csrf, require_roles

router = APIRouter(prefix="/api/admin", tags=["admin"])


def serialize_fee_rule(rule: FeeRule) -> FeeRuleSummary:
    return FeeRuleSummary(
        source_country=rule.source_country,
        destination_country=rule.destination_country,
        fee_percent=rule.fee_rate * Decimal("100"),
        exchange_rate=rule.exchange_rate,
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


@router.get(
    "/dashboard",
    response_model=AdminDashboardSummary,
    dependencies=[Depends(require_roles("admin"))],
)
async def get_dashboard_summary(session: DatabaseSession) -> AdminDashboardSummary:
    today = datetime.now(timezone.utc).date()
    first_day = today - timedelta(days=6)
    window_start = datetime.combine(first_day, time.min, tzinfo=timezone.utc)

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
        await session.scalar(select(func.count(Operation.id)).where(Operation.status == "cancelled")),
    )
    day_column = cast(Operation.created_at, Date)
    daily_rows = await session.execute(
        select(
            day_column.label("day"),
            func.count(Operation.id).label("total"),
            func.count(case((Operation.status == "paid", Operation.id))).label("paid"),
        )
        .where(Operation.created_at >= window_start)
        .group_by(day_column)
        .order_by(day_column)
    )
    daily_by_date = {
        row.day: AdminDashboardDay(day=row.day, total=row.total, paid=row.paid)
        for row in daily_rows.all()
    }

    last_seven_days = [
        daily_by_date.get(day, AdminDashboardDay(day=day, total=0, paid=0))
        for day in (first_day + timedelta(days=offset) for offset in range(7))
    ]
    return AdminDashboardSummary(
        clients=clients or 0,
        agents=agents or 0,
        active_points=active_points or 0,
        active_assignments=active_assignments or 0,
        total_operations=total_operations or 0,
        awaiting_payout=awaiting or 0,
        paid_operations=paid or 0,
        cancelled_operations=cancelled or 0,
        last_seven_days=last_seven_days,
    )


@router.get(
    "/operations",
    response_model=AdminOperationsResponse,
    dependencies=[Depends(require_roles("admin"))],
)
async def list_admin_operations(
    session: DatabaseSession,
    status_filter: Literal["awaiting_payout", "paid", "cancelled"] | None = Query(
        default=None,
        alias="status",
    ),
    search: str | None = Query(default=None, min_length=1, max_length=100),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> AdminOperationsResponse:
    filters = []
    if status_filter is not None:
        filters.append(Operation.status == status_filter)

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
    )


@router.get(
    "/points",
    response_model=list[PointSummary],
    dependencies=[Depends(require_roles("admin"))],
)
async def list_points(session: DatabaseSession) -> list[PointSummary]:
    points = await session.scalars(
        select(PointOfSale).order_by(PointOfSale.country_code, PointOfSale.city, PointOfSale.name)
    )
    return [PointSummary.model_validate(point) for point in points]


@router.post(
    "/points",
    response_model=PointSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def create_point(
    payload: PointCreateRequest,
    session: DatabaseSession,
) -> PointSummary:
    point = PointOfSale(
        name=payload.name,
        city=payload.city,
        country_code=payload.country_code,
        active=True,
    )
    session.add(point)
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
        UserSummary(id=agent.id, full_name=agent.full_name, phone=agent.phone, role="agent")
        for agent in agents
    ]


@router.get(
    "/clients",
    response_model=list[UserSummary],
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
    session: DatabaseSession,
) -> None:
    point = await session.scalar(
        select(PointOfSale).where(PointOfSale.id == payload.point_id, PointOfSale.active.is_(True))
    )
    agent = await session.scalar(
        select(User)
        .join(User.role)
        .where(User.id == payload.agent_id, User.status == "active", Role.name == "agent")
    )
    if point is None or agent is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Point de vente ou agent actif introuvable.",
        )

    assignment = await session.scalar(
        select(PointAgent).where(
            PointAgent.point_id == point.id,
            PointAgent.agent_id == agent.id,
            PointAgent.ended_at.is_(None),
        )
    )
    if assignment is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cet agent est déjà affecté à ce point de vente.",
        )

    session.add(PointAgent(point_id=point.id, agent_id=agent.id))
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette affectation existe déjà.",
        ) from error


@router.post(
    "/point-agents/end",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def end_agent_assignment(
    payload: AgentAssignmentRequest,
    session: DatabaseSession,
) -> None:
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

    assignment.ended_at = datetime.now(timezone.utc)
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
    session: DatabaseSession,
) -> FeeRuleSummary:
    rule = await session.scalar(
        select(FeeRule).where(
            FeeRule.source_country == payload.source_country,
            FeeRule.destination_country == payload.destination_country,
        )
    )
    fee_rate = payload.fee_percent / Decimal("100")
    if rule is None:
        rule = FeeRule(
            source_country=payload.source_country,
            destination_country=payload.destination_country,
            fee_rate=fee_rate,
            exchange_rate=payload.exchange_rate,
            active=payload.active,
        )
        session.add(rule)
    else:
        rule.fee_rate = fee_rate
        rule.exchange_rate = payload.exchange_rate
        rule.active = payload.active

    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette règle de frais est déjà en cours de modification.",
        ) from error

    return serialize_fee_rule(rule)
