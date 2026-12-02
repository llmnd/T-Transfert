from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import Date, case, cast, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..auth_schemas import UserSummary
from ..database import DatabaseSession
from ..models import FeeRule, Operation, PointAgent, PointOfSale, Role, User
from ..operations_schemas import (
    AdminDashboardDay,
    AdminDashboardSummary,
    AgentAssignmentRequest,
    AgentAssignmentSummary,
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
