from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient


class AgentDashboardSession:
    def __init__(self, agent_id) -> None:
        self.agent_id = agent_id
        self.counts = iter([2, 12, 4, 7, 1])

    async def scalar(self, statement):
        assert self.agent_id in statement.compile().params.values()
        assert "ended_at IS NULL" in str(statement)
        return next(self.counts)

    async def execute(self, statement):
        assert self.agent_id in statement.compile().params.values()
        assert "point_agents" in str(statement)
        today = datetime.now(timezone.utc).date()
        return SimpleNamespace(
            all=lambda: [
                SimpleNamespace(day=today - timedelta(days=1), total=4, paid=3)
            ]
        )


@pytest.fixture
def agent_dashboard_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[tuple[TestClient, AgentDashboardSession]]:
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+asyncpg://postgres:postgres@localhost:5432/t_transfert",
    )
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-agent-dashboard")

    from app.database import get_db
    from app.main import app
    from app.models import Role, User
    from app.security import get_current_user

    agent_id = uuid4()
    session = AgentDashboardSession(agent_id)
    user = User(
        id=agent_id,
        full_name="Test Agent",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    async def override_session():
        yield session

    async def override_user():
        return user

    app.dependency_overrides[get_db] = override_session
    app.dependency_overrides[get_current_user] = override_user
    with TestClient(app) as client:
        yield client, session
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_agent_dashboard_returns_assignment_scoped_statistics(
    agent_dashboard_client: tuple[TestClient, AgentDashboardSession],
) -> None:
    client, _ = agent_dashboard_client

    response = client.get("/api/agent/dashboard")

    assert response.status_code == 200
    data = response.json()
    assert data["assigned_points"] == 2
    assert data["total_operations"] == 12
    assert data["awaiting_payout"] == 4
    assert data["paid_operations"] == 7
    assert data["cancelled_operations"] == 1
    assert len(data["last_seven_days"]) == 7
    assert sum(day["total"] for day in data["last_seven_days"]) == 4
    assert sum(day["paid"] for day in data["last_seven_days"]) == 3
