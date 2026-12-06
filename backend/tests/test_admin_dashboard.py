import asyncio
import csv
from collections.abc import Iterator
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from io import StringIO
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
        self.operation_for_update = None
        self.added = []
        self.committed = False
        self.admin_user = None
        self.dashboard_rows = None

    async def scalar(self, statement):
        if self.operation_for_update is not None:
            return self.operation_for_update
        if self.receipt_operation is not None:
            return self.receipt_operation
        if self.admin_operation_total is not None:
            return self.admin_operation_total
        return next(self.counts)

    async def execute(self, statement):
        if self.dashboard_rows is not None:
            return SimpleNamespace(all=lambda: self.dashboard_rows)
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

    def add(self, instance):
        self.added.append(instance)

    async def commit(self):
        self.committed = True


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
    session.admin_user = user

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
    assert data["liquidity_forecasts"] == []


def test_admin_dashboard_includes_period_comparisons_for_seven_thirty_and_ninety_days(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    client, session = dashboard_client
    today = datetime.now(timezone.utc).date()
    session.dashboard_rows = [
        SimpleNamespace(day=today - timedelta(days=days_ago), total=total, paid=paid)
        for days_ago, total, paid in [
            (0, 2, 1),
            (6, 1, 1),
            (7, 4, 3),
            (29, 5, 3),
            (30, 7, 4),
            (89, 11, 5),
            (90, 13, 6),
        ]
    ]

    response = client.get("/api/admin/dashboard")

    assert response.status_code == 200
    data = response.json()
    comparisons = {item["days"]: item for item in data["period_comparisons"]}
    assert comparisons == {
        7: {
            "days": 7,
            "total": 3,
            "paid": 2,
            "previous_total": 4,
            "previous_paid": 3,
        },
        30: {
            "days": 30,
            "total": 12,
            "paid": 8,
            "previous_total": 7,
            "previous_paid": 4,
        },
        90: {
            "days": 90,
            "total": 30,
            "paid": 17,
            "previous_total": 13,
            "previous_paid": 6,
        },
    }
    assert len(data["daily_operations"]) == 90
    assert sum(day["total"] for day in data["daily_operations"]) == 30


def test_admin_liquidity_forecast_uses_net_cash_flow_and_compiles_postgres_queries() -> None:
    from sqlalchemy.dialects import postgresql

    from app.models import CashSession, PointOfSale
    from app.routers.admin import build_admin_liquidity_forecasts

    point = PointOfSale(
        id=uuid4(),
        name="Pikine",
        city="Pikine",
        country_code="SN",
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=uuid4(),
        opened_at=datetime.now(timezone.utc),
        opening_balance=Decimal("75.00"),
        opening_variance=Decimal("0.00"),
        point=point,
        adjustments=[],
    )

    class ForecastSession:
        def __init__(self) -> None:
            self.query_count = 0

        async def execute(self, statement):
            statement.compile(dialect=postgresql.dialect())
            self.query_count += 1
            if self.query_count < 4:
                return SimpleNamespace(all=lambda: [])
            return SimpleNamespace(
                all=lambda: [
                    SimpleNamespace(
                        point_id=point.id,
                        currency="XOF",
                        cash_in=Decimal("700.00"),
                        cash_out=Decimal("1400.00"),
                        observed_days=8,
                    )
                ]
            )

    forecasts = asyncio.run(
        build_admin_liquidity_forecasts(ForecastSession(), [cash_session])
    )

    assert len(forecasts) == 1
    assert forecasts[0].point.name == "Pikine"
    assert forecasts[0].average_daily_net_outflow == Decimal("50.00")
    assert forecasts[0].estimated_days_remaining == Decimal("1.5")
    assert forecasts[0].recommended_replenishment == Decimal("25.00")
    assert forecasts[0].severity == "watch"


def test_admin_points_include_active_cash_session_details() -> None:
    from app.models import CashSession, PointOfSale, Role, User
    from app.routers.admin import list_points

    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    opener = User(
        id=uuid4(),
        full_name="Cashier Agent",
        phone="+221770000111",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    opened_at = datetime(2026, 12, 2, 18, 30, tzinfo=timezone.utc)
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=opener.id,
        opened_at=opened_at,
        opening_balance=Decimal("25000.00"),
        opening_expected_balance=Decimal("24000.00"),
        opening_variance=Decimal("1000.00"),
        point=point,
        opener=opener,
        closer=None,
        adjustments=[],
    )

    class PointSession:
        async def scalars(self, statement):
            statement_text = str(statement)
            if "FROM points_of_sale" in statement_text:
                return iter([point])
            if "FROM cash_sessions" in statement_text:
                return iter([cash_session])
            raise AssertionError(f"Unexpected query: {statement_text}")

        async def execute(self, statement):
            return SimpleNamespace(all=lambda: [])

    results = asyncio.run(list_points(PointSession()))

    assert len(results) == 1
    active_session = results[0].active_cash_session
    assert active_session is not None
    assert active_session.opened_by.full_name == "Cashier Agent"
    assert active_session.opened_at == opened_at
    assert active_session.opening_balance == Decimal("25000.00")
    assert active_session.opening_variance == Decimal("1000.00")


def test_admin_can_rename_a_point_and_audit_the_change() -> None:
    from app.models import PointOfSale, Role, User
    from app.operations_schemas import PointNameUpdateRequest
    from app.routers.admin import update_point_name

    point = PointOfSale(
        id=uuid4(),
        name="P1",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    admin = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )

    class PointNameSession:
        def __init__(self) -> None:
            self.added = []
            self.committed = False

        async def scalar(self, statement):
            return point

        def add(self, instance) -> None:
            self.added.append(instance)

        async def commit(self) -> None:
            self.committed = True

    session = PointNameSession()
    result = asyncio.run(
        update_point_name(
            point.id,
            PointNameUpdateRequest(name="  Agence Liberté 6 Extension  "),
            admin,
            session,
        )
    )

    assert result.name == "Agence Liberté 6 Extension"
    assert point.name == "Agence Liberté 6 Extension"
    assert session.committed
    assert session.added[0].action == "point_renamed"
    assert session.added[0].details == {
        "previous_name": "P1",
        "name": "Agence Liberté 6 Extension",
    }


def test_non_admin_cannot_read_admin_resources(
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
    report_response = client.get(
        "/api/admin/financial-report",
        params={"start_date": "2026-12-01", "end_date": "2026-12-02"},
    )
    closing_response = client.get("/api/admin/cash-closings")
    audit_response = client.get("/api/admin/audit-events")
    app.dependency_overrides.pop(get_current_user, None)

    assert response.status_code == 403
    assert report_response.status_code == 403
    assert closing_response.status_code == 403
    assert audit_response.status_code == 403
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
            refund_amount=None,
            refunded_by=None,
            refunded_at=None,
            refund_agent=None,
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
        refund_amount=None,
        refunded_by=None,
        refunded_at=None,
        refund_agent=None,
        receipt=SimpleNamespace(qr_reference="receipt-qr-reference"),
    )

    response = client.get(f"/api/admin/operations/{session.receipt_operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["receipt_number"] == "TT-ADMIN-RECEIPT-1"
    assert response.json()["sender_phone"] == "+235660000001"
    assert response.json()["recipient_phone"] == "+221770000001"
    assert response.json()["qr_reference"] == "receipt-qr-reference"


def test_admin_cancellation_keeps_deposit_in_cash_pending_agent_refund(
    dashboard_client: tuple[TestClient, DashboardSession],
) -> None:
    from app.main import app
    from app.models import OperationEvent
    from app.security import require_csrf

    client, session = dashboard_client
    admin = session.admin_user
    recorder = SimpleNamespace(
        id=uuid4(),
        full_name="Deposit Agent",
        phone="+221770000002",
    )
    now = datetime.now(timezone.utc)
    operation = SimpleNamespace(
        id=uuid4(),
        receipt_number="TT-CANCEL-1",
        sender_name="Sender Name",
        sender_phone="+221770000001",
        recipient_name="Recipient Name",
        recipient_phone="+235660000001",
        source_country="SN",
        destination_country="TD",
        source_currency="XOF",
        destination_currency="XAF",
        amount_sent=Decimal("1000.00"),
        fee_rate=Decimal("0.02"),
        fee_amount=Decimal("20.00"),
        exchange_rate=Decimal("1"),
        amount_to_receive=Decimal("980.00"),
        sender_pays_fee=False,
        payout_method=None,
        payout_reference=None,
        payout_fee_amount=Decimal("0.00"),
        source_point=SimpleNamespace(
            id=uuid4(),
            name="Dakar",
            city="Dakar",
            country_code="SN",
            active=True,
        ),
        destination_point=SimpleNamespace(
            id=uuid4(),
            name="N'Djamena",
            city="N'Djamena",
            country_code="TD",
            active=True,
        ),
        status="awaiting_payout",
        created_at=now,
        paid_at=None,
        recorder=recorder,
        payout_agent=None,
        cancellation_agent=None,
        cancelled_by=None,
        cancelled_at=None,
        cancellation_reason=None,
        refund_amount=None,
        refunded_by=None,
        refunded_at=None,
        refund_agent=None,
        events=[],
    )
    session.operation_for_update = operation

    async def allow_csrf() -> None:
        return None

    app.dependency_overrides[require_csrf] = allow_csrf
    response = client.post(
        f"/api/admin/operations/{operation.id}/cancel",
        json={"reason": "Demande du client"},
    )
    app.dependency_overrides.pop(require_csrf, None)

    assert response.status_code == 200
    assert response.json()["status"] == "cancelled_pending_refund"
    assert response.json()["refund_amount"] == "1000.00"
    assert response.json()["cancelled_by"]["id"] == str(admin.id)
    assert operation.refund_amount == Decimal("1000.00")
    assert operation.status == "cancelled_pending_refund"
    assert session.committed
    cancellation_event = next(item for item in operation.events if isinstance(item, OperationEvent))
    assert cancellation_event.actor.id == admin.id
    assert "Remboursement en attente" in cancellation_event.reason


def test_financial_csv_includes_cash_closing_adjustment_details(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.routers import admin

    adjustment = SimpleNamespace(
        direction="in",
        amount=Decimal("25.00"),
        reason="=SUM(1,1)",
    )
    closing = SimpleNamespace(
        point=SimpleNamespace(name="Agence Dakar", city="Dakar"),
        currency="XOF",
        closed_by=SimpleNamespace(full_name="Agent Dakar"),
        cash_deposits=Decimal("100.00"),
        cash_payouts=Decimal("30.00"),
        theoretical_balance=Decimal("95.00"),
        counted_balance=Decimal("95.00"),
        variance=Decimal("0.00"),
        adjustment_total=Decimal("25.00"),
        adjustments=[adjustment],
        business_date=date(2026, 12, 2),
    )
    cash_session = SimpleNamespace(
        point=SimpleNamespace(name="Agence Dakar", city="Dakar"),
        currency="XOF",
        opened_by=SimpleNamespace(full_name="Agent Dakar"),
        opened_at=datetime(2026, 12, 2, 8, tzinfo=timezone.utc),
        closed_at=datetime(2026, 12, 2, 17, tzinfo=timezone.utc),
        cash_deposits=Decimal("100.00"),
        cash_payouts=Decimal("30.00"),
        theoretical_balance=Decimal("95.00"),
        counted_balance=Decimal("95.00"),
        variance=Decimal("0.00"),
        adjustment_total=Decimal("25.00"),
        adjustments=[adjustment],
    )

    point_id = uuid4()
    agent_id = uuid4()
    received_filters = []

    async def report_for_period(
        session,
        start_date,
        end_date,
        point_id=None,
        agent_id=None,
    ):
        received_filters.append((point_id, agent_id))
        return SimpleNamespace(
            operations=[],
            payouts=[],
            cash_closings=[closing],
            cash_sessions=[cash_session],
        )

    monkeypatch.setattr(admin, "build_admin_financial_report", report_for_period)
    response = asyncio.run(
        admin.export_admin_financial_report(
            object(),
            start_date=date(2026, 12, 2),
            end_date=date(2026, 12, 2),
            point_id=point_id,
            agent_id=agent_id,
        )
    )

    assert received_filters == [(point_id, agent_id)]
    rows = list(csv.reader(StringIO(response.body.decode("utf-8-sig"))))
    assert rows[0][-3:] == ["ajustement_net", "details_ajustements", "date"]
    assert rows[1][-3:] == [
        "25.00",
        "in:25.00 - '=SUM(1,1)",
        "2026-12-02",
    ]
    assert rows[2][0] == "session_caisse"
    assert rows[2][-3:] == [
        "25.00",
        "in:25.00 - '=SUM(1,1)",
        "2026-12-02",
    ]


def test_cash_alert_settings_are_saved_with_an_audit_reason() -> None:
    from app.models import AuditEvent, CashAlertConfig, Role, User
    from app.operations_schemas import CashAlertSettingsRequest
    from app.routers.admin import update_cash_alert_settings

    admin = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )

    class SettingsSession:
        def __init__(self) -> None:
            self.added = []
            self.committed = False

        async def scalar(self, statement):
            return None

        def add(self, instance) -> None:
            self.added.append(instance)

        async def commit(self) -> None:
            self.committed = True

    session = SettingsSession()
    result = asyncio.run(
        update_cash_alert_settings(
            CashAlertSettingsRequest(
                variance_threshold_xof=Decimal("10.00"),
                variance_threshold_xaf=Decimal("20.00"),
                open_session_hours=0,
                reason="Seuil validé par la direction",
            ),
            admin,
            session,
        )
    )

    config = next(item for item in session.added if isinstance(item, CashAlertConfig))
    audit = next(item for item in session.added if isinstance(item, AuditEvent))
    assert session.committed
    assert config.variance_threshold_xof == Decimal("10.00")
    assert config.open_session_hours == 0
    assert result.updated_by.id == admin.id
    assert audit.action == "cash_alert_settings_updated"
    assert audit.details["reason"] == "Seuil validé par la direction"


def test_cash_alert_variance_threshold_includes_all_nonzero_when_disabled() -> None:
    from app.routers.admin import variance_exceeds_threshold

    assert variance_exceeds_threshold(Decimal("0.01"), Decimal("0"))
    assert variance_exceeds_threshold(Decimal("-10.00"), Decimal("10.00"))
    assert not variance_exceeds_threshold(Decimal("9.99"), Decimal("10.00"))
    assert not variance_exceeds_threshold(None, Decimal("0"))


def test_audit_search_returns_filtered_page_with_actor_details() -> None:
    from app.models import AuditEvent, Role, User
    from app.routers.admin import list_audit_events

    actor = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )
    event = AuditEvent(
        id=uuid4(),
        actor_id=actor.id,
        actor=actor,
        action="cash_alert_settings_updated",
        entity_type="cash_alert_settings",
        details={"reason": "seuil ajusté"},
        created_at=datetime.now(timezone.utc),
    )

    class AuditSession:
        async def scalar(self, statement):
            assert "%seuil%" in statement.compile().params.values()
            return 1

        async def scalars(self, statement):
            query = str(statement)
            assert "%seuil%" in statement.compile().params.values()
            assert "LIMIT" in query
            assert "OFFSET" in query
            return [event]

    result = asyncio.run(
        list_audit_events(
            AuditSession(),
            search="seuil",
            limit=1,
            offset=2,
        )
    )

    assert result.total == 1
    assert result.limit == 1
    assert result.offset == 2
    assert result.items[0].actor.full_name == "Test Admin"
    assert result.items[0].details["reason"] == "seuil ajusté"
