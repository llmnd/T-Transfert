from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient


class DashboardSession:
    def __init__(self) -> None:
        self.counts = iter([8, 3, 5, 6, 12, 4, 7, 1])
        self.admin_operation_total = None
        self.operations = []
        self.receipt_operation = None
        self.last_operation_statement = None

    async def scalar(self, statement):
        if self.receipt_operation is not None:
            return self.receipt_operation
        if self.admin_operation_total is not None:
            return self.admin_operation_total
        return next(self.counts)

    async def execute(self, statement):
        today = datetime.now(timezone.utc).date()
        return SimpleNamespace(
            all=lambda: [
                SimpleNamespace(
                    day=today - timedelta(days=1),
                    total=4,
                    paid=3,
                )
            ]
        )

    async def scalars(self, statement):
        self.last_operation_statement = statement
        return iter(self.operations)


@pytest.fixture
def dashboard_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[tuple[TestClient, DashboardSession]]:
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+asyncpg://postgres:postgres@localhost:5432/t_transfert",
    )
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-dashboard-only")

    from app.database import get_db
    from app.main import app
    from app.models import Role, User
    from app.security import get_current_user

    session = DashboardSession()
    user = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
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


def test_admin_dashboard_returns_real_counts_and_seven_day_chart_data(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    client, _ = dashboard_client

    response = client.get("/api/admin/dashboard")

    assert response.status_code == 200
    data = response.json()
    assert data["clients"] == 8
    assert data["agents"] == 3
    assert data["active_points"] == 5
    assert data["active_assignments"] == 6
    assert data["total_operations"] == 12
    assert data["awaiting_payout"] == 4
    assert data["paid_operations"] == 7
    assert data["cancelled_operations"] == 1
    assert len(data["last_seven_days"]) == 7
    assert sum(day["total"] for day in data["last_seven_days"]) == 4
    assert sum(day["paid"] for day in data["last_seven_days"]) == 3


def test_non_admin_cannot_read_admin_dashboard(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    from app.security import get_current_user
    from app.main import app
    from app.models import Role, User

    client, session = dashboard_client
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    async def override_agent():
        return agent

    app.dependency_overrides[get_current_user] = override_agent
    response = client.get("/api/admin/dashboard")
    app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 403
    assert next(session.counts) == 8


def test_admin_can_search_and_review_operation_details(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    client, session = dashboard_client
    recorder = SimpleNamespace(
        id=uuid4(),
        full_name="Test Agent",
        phone="+235660000000",
    )
    source_point = SimpleNamespace(
        id=uuid4(),
        name="Agence N’Djamena",
        city="N’Djamena",
        country_code="TD",
        active=True,
    )
    destination_point = SimpleNamespace(
        id=uuid4(),
        name="Agence Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    created_at = datetime.now(timezone.utc)
    session.admin_operation_total = 1
    session.operations = [
        SimpleNamespace(
            id=uuid4(),
            receipt_number="TT-ADMIN-1",
            sender_name="Moussa Diallo",
            sender_phone="+235660000001",
            recipient_name="Awa Ndiaye",
            recipient_phone="+221770000001",
            source_country="TD",
            destination_country="SN",
            source_currency="XAF",
            destination_currency="XOF",
            amount_sent=Decimal("10000.00"),
            fee_rate=Decimal("0.0700"),
            fee_amount=Decimal("700.00"),
            exchange_rate=Decimal("1.00000000"),
            amount_to_receive=Decimal("9300.00"),
            sender_pays_fee=False,
            payout_method=None,
            payout_reference=None,
            payout_fee_amount=Decimal("0.00"),
            source_point=source_point,
            destination_point=destination_point,
            status="awaiting_payout",
            created_at=created_at,
            paid_at=None,
            recorder=recorder,
            payout_agent=None,
            cancellation_agent=None,
            cancelled_at=None,
            cancellation_reason=None,
            events=[
                SimpleNamespace(
                    event_type="deposit_recorded",
                    reason=None,
                    created_at=created_at,
                    actor=recorder,
                )
            ],
        )
    ]

    response = client.get(
        "/api/admin/operations",
        params={"status": "awaiting_payout", "search": "Awa", "limit": 1, "offset": 0},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 1
    assert data["items"][0]["receipt_number"] == "TT-ADMIN-1"
    assert data["items"][0]["sender_phone"] == "+235660000001"
    assert data["items"][0]["recorded_by"]["full_name"] == "Test Agent"
    assert data["items"][0]["paid_by"] is None
    assert data["items"][0]["events"][0]["actor"]["phone"] == "+235660000000"
    assert data["items"][0]["qr_reference"] is None

    parameters = session.last_operation_statement.compile().params.values()
    assert "awaiting_payout" in parameters
    assert "%Awa%" in parameters


def test_non_admin_cannot_read_admin_operations(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    from app.main import app
    from app.models import Role, User
    from app.security import get_current_user

    client, session = dashboard_client
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    async def override_agent():
        return agent

    app.dependency_overrides[get_current_user] = override_agent
    response = client.get("/api/admin/operations")
    receipt_response = client.get(f"/api/admin/operations/{uuid4()}/receipt")
    app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 403
    assert receipt_response.status_code == 403
    assert session.last_operation_statement is None


def test_admin_can_generate_receipt_for_any_transfer_status(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    client, session = dashboard_client
    now = datetime.now(timezone.utc)
    session.receipt_operation = SimpleNamespace(
        id=uuid4(),
        receipt_number="TT-ADMIN-RECEIPT-1",
        sender_name="Sender Name",
        sender_phone="+235660000001",
        recipient_name="Recipient Name",
        recipient_phone="+221770000001",
        source_country="TD",
        destination_country="SN",
        source_currency="XAF",
        destination_currency="XOF",
        amount_sent=Decimal("10000.00"),
        fee_rate=Decimal("0.0700"),
        fee_amount=Decimal("700.00"),
        exchange_rate=Decimal("1.00000000"),
        amount_to_receive=Decimal("9300.00"),
        sender_pays_fee=False,
        payout_method=None,
        payout_reference=None,
        payout_fee_amount=Decimal("0.00"),
        source_point=SimpleNamespace(
            id=uuid4(),
            name="Agence N’Djamena",
            city="N’Djamena",
            country_code="TD",
            active=True,
        ),
        destination_point=SimpleNamespace(
            id=uuid4(),
            name="Agence Dakar",
            city="Dakar",
            country_code="SN",
            active=True,
        ),
        status="awaiting_payout",
        created_at=now,
        paid_at=None,
        receipt=SimpleNamespace(qr_reference="receipt-qr-reference"),
    )

    response = client.get(f"/api/admin/operations/{session.receipt_operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["receipt_number"] == "TT-ADMIN-RECEIPT-1"
    assert response.json()["sender_phone"] == "+235660000001"
    assert response.json()["recipient_phone"] == "+221770000001"
    assert response.json()["qr_reference"] == "receipt-qr-reference"
