from collections.abc import Iterator
import base64
import struct
from datetime import datetime, timezone
from decimal import Decimal
import zlib
from uuid import uuid4

import pytest
from sqlalchemy import inspect
from fastapi.testclient import TestClient


def build_signature_data_url() -> str:
    width = 320
    height = 120
    raw_image = b"".join(
        b"\x00" + bytes((255, 255, 255, 255)) * width
        for _ in range(height)
    )

    def png_chunk(chunk_type: bytes, chunk_data: bytes) -> bytes:
        content = chunk_type + chunk_data
        return (
            struct.pack(">I", len(chunk_data))
            + content
            + struct.pack(">I", zlib.crc32(content) & 0xFFFFFFFF)
        )

    png = (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(
            b"IHDR",
            struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0),
        )
        + png_chunk(b"IDAT", zlib.compress(raw_image))
        + png_chunk(b"IEND", b"")
    )
    return f"data:image/png;base64,{base64.b64encode(png).decode('ascii')}"


class QueueSession:
    def __init__(self, scalar_results: list[object | None]) -> None:
        self.scalar_results = list(scalar_results)
        self.added: list[object] = []
        self.committed = False

    async def scalar(self, statement):
        assert self.scalar_results, f"Unexpected scalar query: {statement}"
        return self.scalar_results.pop(0)

    def add(self, instance: object) -> None:
        self.added.append(instance)

    async def commit(self) -> None:
        self.committed = True

    async def flush(self) -> None:
        for instance in self.added:
            if hasattr(instance, "id") and getattr(instance, "id") is None:
                instance.id = uuid4()

    def add_all(self, instances: list[object]) -> None:
        self.added.extend(instances)

    async def rollback(self) -> None:
        self.committed = False


class RowsSession:
    def __init__(
        self,
        rows: list[object],
        expected_phone: str,
        expected_search: str | None = None,
    ) -> None:
        self.rows = rows
        self.expected_phone = expected_phone
        self.expected_search = expected_search

    async def scalar(self, statement):
        parameters = statement.compile().params.values()
        assert self.expected_phone in parameters
        assert "count(operations.id)" in str(statement)
        return len(self.rows)

    async def scalars(self, statement):
        statement_text = str(statement)
        assert self.expected_phone in statement.compile().params.values()
        assert "operations.sender_phone" in statement_text
        assert "operations.recipient_phone" in statement_text
        if self.expected_search:
            assert f"%{self.expected_search}%" in statement.compile().params.values()
        assert "LIMIT" in statement_text
        assert "OFFSET" in statement_text
        return self.rows


class AgentHistorySession:
    def __init__(self, agent_id, operation) -> None:
        self.agent_id = agent_id
        self.operation = operation

    async def scalar(self, statement):
        compiled = statement.compile()
        statement_text = str(statement)
        assert self.agent_id in compiled.params.values()
        assert "point_agents" in statement_text
        assert "ended_at IS NULL" in statement_text
        assert "operations.status =" in statement_text
        assert "%TT-TEST-1%" in compiled.params.values()
        return 1

    async def scalars(self, statement):
        compiled = statement.compile()
        statement_text = str(statement)
        assert self.agent_id in compiled.params.values()
        assert self.operation.status in compiled.params.values()
        assert "%TT-TEST-1%" in compiled.params.values()
        assert "LIMIT" in statement_text
        assert "OFFSET" in statement_text
        return [self.operation]


class AgentHistoryRowsSession:
    def __init__(self, agent_id, operations) -> None:
        self.agent_id = agent_id
        self.operations = operations

    async def scalar(self, statement):
        assert self.agent_id in statement.compile().params.values()
        assert "count(operations.id)" in str(statement)
        return len(self.operations)

    async def scalars(self, statement):
        assert self.agent_id in statement.compile().params.values()
        assert "LIMIT" in str(statement)
        return self.operations


class AgentOperationListSession:
    def __init__(self, agent_id, operation) -> None:
        self.agent_id = agent_id
        self.operation = operation

    async def scalars(self, statement):
        assert self.agent_id in statement.compile().params.values()
        assert "point_agents" in str(statement)
        return [self.operation]


class QrLookupSession:
    def __init__(
        self,
        result: object | None,
        expected_agent_id,
        expected_reference: str,
    ) -> None:
        self.result = result
        self.expected_agent_id = expected_agent_id
        self.expected_reference = expected_reference

    async def scalar(self, statement):
        compiled = statement.compile()
        parameters = compiled.params.values()
        assert self.expected_agent_id in parameters
        assert self.expected_reference in parameters
        assert "point_agents" in str(statement)
        assert "destination_point_id" in str(statement)
        assert "ended_at IS NULL" in str(statement)
        return self.result


class ReceiptLookupSession:
    def __init__(
        self,
        result: object | None,
        expected_parameters: list[object],
        required_fragments: list[str],
    ) -> None:
        self.result = result
        self.expected_parameters = expected_parameters
        self.required_fragments = required_fragments

    async def scalar(self, statement):
        parameters = statement.compile().params.values()
        assert all(value in parameters for value in self.expected_parameters)
        statement_text = str(statement)
        assert all(fragment in statement_text for fragment in self.required_fragments)
        return self.result


@pytest.fixture
def api_for_user(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[tuple[TestClient, dict[str, object]]]:
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+asyncpg://postgres:postgres@localhost:5432/t_transfert",
    )
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-operations-only")

    from app.database import get_db
    from app.main import app
    from app.security import get_current_user, require_csrf

    state: dict[str, object] = {}

    async def override_session():
        yield state["session"]

    async def override_user():
        return state["user"]

    async def override_csrf() -> None:
        return None

    app.dependency_overrides[get_db] = override_session
    app.dependency_overrides[get_current_user] = override_user
    app.dependency_overrides[require_csrf] = override_csrf
    with TestClient(app) as client:
        yield client, state
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(require_csrf, None)


def build_test_operation():
    from app.models import Operation, PointOfSale, Receipt

    now = datetime.now(timezone.utc)
    source = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    destination = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    operation = Operation(
        id=uuid4(),
        receipt_number="TT-TEST-1",
        sender_name="Sender Test",
        sender_phone="+221770000001",
        recipient_name="Recipient Test",
        recipient_phone="+235660000000",
        source_country="SN",
        destination_country="TD",
        source_currency="XOF",
        destination_currency="XAF",
        amount_sent=Decimal("1000.00"),
        fee_rate=Decimal("0.02"),
        exchange_rate=Decimal("1.5"),
        fee_amount=Decimal("20.00"),
        amount_to_receive=Decimal("1470.00"),
        sender_pays_fee=False,
        payout_fee_amount=Decimal("0.00"),
        source_point_id=source.id,
        destination_point_id=destination.id,
        source_point=source,
        destination_point=destination,
        recorded_by=uuid4(),
        request_key=uuid4(),
        status="awaiting_payout",
        created_at=now,
    )
    operation.receipt = Receipt(
        id=uuid4(),
        receipt_number=operation.receipt_number,
        qr_reference="test-receipt-reference",
        issued_at=now,
    )
    return operation


def test_reverse_route_fee_is_deducted_before_currency_conversion() -> None:
    from app.transfer_pricing import calculate_payout_amounts

    fee, payout_fee, receive = calculate_payout_amounts(
        Decimal("1000.00"),
        Decimal("0.07"),
        Decimal("1.5"),
        sender_pays_fee=False,
        payout_method="cash",
    )

    assert fee == Decimal("70.00")
    assert payout_fee == Decimal("0.00")
    assert receive == Decimal("1395.00")


def test_agent_operation_history_filters_and_paginates_assigned_point_operations(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    agent_id = uuid4()
    agent = User(
        id=agent_id,
        full_name="Test Agent",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    operation = build_test_operation()
    operation.status = "paid"
    operation.paid_at = datetime.now(timezone.utc)
    operation.paid_by = agent_id
    operation.payout_method = "cash"
    state["session"] = AgentHistorySession(agent_id, operation)
    state["user"] = agent

    response = client.get(
        "/api/agent/operations/history",
        params={"status": "paid", "search": "TT-TEST-1", "limit": 1, "offset": 0},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 1
    assert data["limit"] == 1
    assert data["offset"] == 0
    assert len(data["items"]) == 1
    assert data["items"][0]["receipt_number"] == "TT-TEST-1"
    assert data["items"][0]["status"] == "paid"


def test_agent_history_keeps_separate_transfers_for_the_same_recipient(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    agent_id = uuid4()
    agent = User(
        id=agent_id,
        full_name="Test Agent",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    first = build_test_operation()
    first.sender_name = "Sender A"
    first.sender_phone = "+221770000001"
    second = build_test_operation()
    second.receipt_number = "TT-TEST-2"
    second.receipt.receipt_number = "TT-TEST-2"
    second.sender_name = "Sender B"
    second.sender_phone = "+221770000002"
    second.recipient_phone = first.recipient_phone
    state["session"] = AgentHistoryRowsSession(agent_id, [second, first])
    state["user"] = agent

    response = client.get("/api/agent/operations/history")

    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 2
    assert {item["receipt_number"] for item in payload["items"]} == {
        "TT-TEST-1",
        "TT-TEST-2",
    }
    assert {item["sender_name"] for item in payload["items"]} == {
        "Sender A",
        "Sender B",
    }


@pytest.mark.parametrize(
    ("sender_pays_fee", "payout_method", "expected_receive"),
    [
        (False, "cash", Decimal("4650.00")),
        (False, "wave", Decimal("4600.00")),
        (True, "cash", Decimal("5000.00")),
        (True, "wave", Decimal("4950.00")),
    ],
)
def test_reverse_route_net_amount_reflects_fee_payer_and_wave_choice(
    sender_pays_fee: bool,
    payout_method: str,
    expected_receive: Decimal,
) -> None:
    from app.transfer_pricing import calculate_payout_amounts

    fee, payout_fee, receive = calculate_payout_amounts(
        Decimal("5000.00"),
        Decimal("0.07"),
        Decimal("1"),
        sender_pays_fee,
        payout_method,
        Decimal("0.01"),
    )

    assert fee == Decimal("350.00")
    assert payout_fee == (Decimal("50.00") if payout_method == "wave" else Decimal("0.00"))
    assert receive == expected_receive


@pytest.mark.parametrize(
    ("sender_pays_fee", "has_open_cash_session", "expected_receive"),
    [
        (False, True, "980.00"),
        (True, True, "1000.00"),
        (False, False, None),
    ],
)
def test_agent_records_cash_deposit_using_fixed_exchange_parity(
    api_for_user: tuple[TestClient, object],
    sender_pays_fee: bool,
    has_open_cash_session: bool,
    expected_receive: str | None,
) -> None:
    from app.models import CashSession, FeeRule, PointAgent, PointOfSale, Role, User

    client, state = api_for_user
    agent_id = uuid4()
    agent = User(
        id=agent_id,
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    source = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    destination = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    assignment = PointAgent(
        point_id=source.id,
        agent_id=agent_id,
        assigned_at=datetime.now(timezone.utc),
    )
    fee_rule = FeeRule(
        id=uuid4(),
        source_country="SN",
        destination_country="TD",
        fee_rate=Decimal("0.02"),
        exchange_rate=Decimal("1.5"),
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=source.id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("500.00"),
    )
    session = QueueSession(
        [None, source, destination, assignment, fee_rule, cash_session if has_open_cash_session else None]
    )
    state["user"] = agent
    state["session"] = session
    key = uuid4()

    response = client.post(
        "/api/agent/operations",
        headers={"Idempotency-Key": str(key)},
        json={
            "sender_name": "Sender Test",
            "sender_phone": "+221770000001",
            "recipient_name": "Recipient Test",
            "recipient_phone": "+235660000000",
            "amount_sent": "1000.00",
            "sender_pays_fee": sender_pays_fee,
            "source_point_id": str(source.id),
            "destination_point_id": str(destination.id),
        },
    )

    if not has_open_cash_session:
        assert response.status_code == 409
        assert "Ouvrez une session" in response.json()["detail"]
        assert not session.committed
        return

    assert response.status_code == 201
    assert response.json()["fee_amount"] == "20.00"
    assert response.json()["amount_to_receive"] == expected_receive
    assert response.json()["sender_pays_fee"] is sender_pays_fee
    assert response.json()["source_currency"] == "XOF"
    assert response.json()["destination_currency"] == "XAF"
    assert response.json()["exchange_rate"] == "1"
    assert response.json()["qr_reference"]
    operation = next(item for item in session.added if getattr(item, "receipt_number", None))
    assert operation.deposit_cash_session_id == cash_session.id
    assert session.committed


def test_agent_cannot_record_transfer_without_configured_fee_rule(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import PointAgent, PointOfSale, Role, User

    client, state = api_for_user
    agent_id = uuid4()
    agent = User(
        id=agent_id,
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    source = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    destination = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    assignment = PointAgent(
        point_id=source.id,
        agent_id=agent_id,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([None, source, destination, assignment, None])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        "/api/agent/operations",
        headers={"Idempotency-Key": str(uuid4())},
        json={
            "sender_name": "Sender Test",
            "recipient_name": "Recipient Test",
            "recipient_phone": "+235660000000",
            "amount_sent": "1000.00",
            "source_point_id": str(source.id),
            "destination_point_id": str(destination.id),
        },
    )

    assert response.status_code == 409
    assert "frais" in response.json()["detail"]
    assert session.added == []
    assert not session.committed


def test_agent_opens_cash_session_and_traces_handover_variance(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, PointOfSale, Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Incoming Agent",
        phone="+221770000090",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    previous_agent = User(
        id=uuid4(),
        full_name="Previous Agent",
        phone="+221770000091",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    previous = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=previous_agent.id,
        opening_balance=Decimal("1000.00"),
        opening_expected_balance=None,
        opening_variance=Decimal("0.00"),
        closed_by=previous_agent.id,
        closed_at=datetime.now(timezone.utc),
        adjustment_total=Decimal("0.00"),
        theoretical_balance=Decimal("1200.00"),
        counted_balance=Decimal("1200.00"),
        variance=Decimal("0.00"),
        point=point,
        opener=previous_agent,
        closer=previous_agent,
        adjustments=[],
    )
    state["user"] = agent
    queue_session = QueueSession(
        [None, point, None, None, previous, Decimal("0"), Decimal("0"), Decimal("0")]
    )
    state["session"] = queue_session
    response = client.post(
        "/api/agent/cash-sessions/open",
        json={"point_id": str(point.id), "opening_balance": "1180.00"},
    )

    assert response.status_code == 201
    assert response.json()["opening_expected_balance"] == "1200.00"
    assert response.json()["opening_variance"] == "-20.00"
    assert response.json()["opened_by"]["id"] == str(agent.id)
    opened_session = next(
        item for item in queue_session.added if isinstance(item, CashSession)
    )
    assert inspect(opened_session).attrs.closer.loaded_value is None
    assert inspect(opened_session).attrs.adjustments.loaded_value == []
    assert queue_session.committed


def test_agent_must_close_previous_session_before_opening_another(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, PointOfSale, Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Reassigned Agent",
        phone="+221770000093",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    current_point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    previous_session = CashSession(
        id=uuid4(),
        point_id=uuid4(),
        currency="XAF",
        opened_by=agent.id,
        opening_balance=Decimal("100.00"),
        opening_expected_balance=None,
        opening_variance=Decimal("0.00"),
        point=current_point,
        opener=agent,
        adjustments=[],
    )

    class OpenCashSessionLookup(QueueSession):
        async def scalar(self, statement):
            statement_text = str(statement)
            parameters = statement.compile().params.values()
            if "cash_sessions.opened_by" in statement_text:
                assert agent.id in parameters
                assert "cash_sessions.closed_at IS NULL" in statement_text
                return previous_session.id
            if "point_agents" in statement_text:
                return current_point
            return None

    state["user"] = agent
    state["session"] = OpenCashSessionLookup([])

    response = client.post(
        "/api/agent/cash-sessions/open",
        json={"point_id": str(current_point.id), "opening_balance": "100.00"},
    )

    assert response.status_code == 409
    assert "Clôturez" in response.json()["detail"]


def test_agent_closes_owned_cash_session_with_a_counted_variance(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, CashSessionAdjustment, PointOfSale, Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Closing Agent",
        phone="+221770000092",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("100.00"),
        opening_expected_balance=Decimal("100.00"),
        opening_variance=Decimal("0.00"),
        opened_at=datetime.now(timezone.utc),
        point=point,
        opener=agent,
        adjustments=[
            CashSessionAdjustment(
                id=uuid4(),
                cash_session_id=uuid4(),
                direction="in",
                amount=Decimal("50.00"),
                reason="Fonds ajoutés à la caisse",
                recorded_by=agent.id,
                created_at=datetime.now(timezone.utc),
            )
        ],
    )
    cash_session.adjustments[0].cash_session_id = cash_session.id
    state["user"] = agent
    queue_session = QueueSession(
        [
            cash_session,
            Decimal("20.00"),
            Decimal("5.00"),
            Decimal("0.00"),
            Decimal("20.00"),
            Decimal("5.00"),
            Decimal("0.00"),
        ]
    )
    state["session"] = queue_session
    response = client.post(
        f"/api/agent/cash-sessions/{cash_session.id}/close",
        json={
            "counted_balance": "110.00",
            "adjustments": [{"direction": "out", "amount": "5.00", "reason": "Frais divers"}],
        },
    )

    assert response.status_code == 200
    assert response.json()["theoretical_balance"] == "160.00"
    assert response.json()["adjustment_total"] == "45.00"
    assert response.json()["variance"] == "-50.00"
    assert response.json()["adjustments"][0]["reason"] == "Fonds ajoutés à la caisse"
    assert response.json()["adjustments"][1]["reason"] == "Frais divers"
    assert cash_session.closed_by == agent.id
    assert queue_session.committed


def test_client_transfer_list_is_scoped_to_the_authenticated_phone(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    phone = "+235660000000"
    user = User(
        id=uuid4(),
        full_name="Test Client",
        phone=phone,
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
    )
    state["user"] = user
    state["session"] = RowsSession(
        [build_test_operation()],
        expected_phone=phone,
        expected_search="TT-TEST-1",
    )

    response = client.get(
        "/api/client/transfers",
        params={"search": "TT-TEST-1", "limit": 1, "offset": 0},
    )

    assert response.status_code == 200
    assert len(response.json()["items"]) == 1
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["recipient_name"] == "Recipient Test"
    assert response.json()["items"][0]["direction"] == "received"
    assert "recipient_phone" not in response.json()["items"][0]


def test_client_transfer_list_includes_transfers_sent_by_authenticated_phone(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    phone = "+235660000001"
    user = User(
        id=uuid4(),
        full_name="Test Sender",
        phone=phone,
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
    )
    operation = build_test_operation()
    operation.sender_phone = phone
    state["user"] = user
    state["session"] = RowsSession([operation], expected_phone=phone)

    response = client.get("/api/client/transfers")

    assert response.status_code == 200
    assert len(response.json()["items"]) == 1
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["direction"] == "sent"


def test_non_client_cannot_access_client_transfer_list(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    state["user"] = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["session"] = RowsSession([], expected_phone="")

    response = client.get("/api/client/transfers")

    assert response.status_code == 403


def test_admin_can_list_active_agent_assignments(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import PointAgent, PointOfSale, Role, User

    client, state = api_for_user
    point = PointOfSale(
        id=uuid4(),
        name="Dakar Plateau",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=point.id,
        agent_id=agent.id,
        point=point,
        agent=agent,
        assigned_at=datetime.now(timezone.utc),
    )

    class AssignmentSession:
        async def scalars(self, statement):
            return [assignment]

    state["user"] = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )
    state["session"] = AssignmentSession()

    response = client.get("/api/admin/point-agents")

    assert response.status_code == 200
    assert response.json()[0]["agent_name"] == "Test Agent"
    assert response.json()[0]["point"]["name"] == "Dakar Plateau"


def test_point_agent_model_allows_only_one_active_assignment() -> None:
    from app.models import PointAgent

    assignment_index = next(
        index
        for index in inspect(PointAgent).local_table.indexes
        if index.name == "uq_point_agents_one_active_agent"
    )

    assert assignment_index.unique
    assert str(assignment_index.dialect_options["postgresql"]["where"]) == "ended_at IS NULL"


def test_admin_can_reassign_agent_with_audited_reason(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import AuditEvent, PointAgent, PointOfSale, Role, User

    client, state = api_for_user
    now = datetime.now(timezone.utc)
    current_point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    target_point = PointOfSale(
        id=uuid4(),
        name="Thiès",
        city="Thiès",
        country_code="SN",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        country_code="SN",
        city="Dakar",
        address="Rue 1",
    )
    assignment = PointAgent(
        point_id=current_point.id,
        agent_id=agent.id,
        point=current_point,
        agent=agent,
        assigned_at=now,
    )
    session = QueueSession([agent, target_point, assignment, None])
    state["session"] = session
    state["user"] = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )

    response = client.post(
        "/api/admin/point-agents/reassign",
        json={
            "current_point_id": str(current_point.id),
            "point_id": str(target_point.id),
            "agent_id": str(agent.id),
            "reason": "Réorganisation des équipes",
        },
    )

    new_assignment = next(
        item for item in session.added if isinstance(item, PointAgent)
    )
    audit_event = next(item for item in session.added if isinstance(item, AuditEvent))
    assert response.status_code == 204
    assert assignment.ended_at is not None
    assert new_assignment.point_id == target_point.id
    assert new_assignment.agent_id == agent.id
    assert audit_event.action == "agent_reassigned_to_point"
    assert audit_event.details["reason"] == "Réorganisation des équipes"
    assert session.committed


def test_admin_cannot_reassign_agent_with_open_cash_session(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import PointAgent, PointOfSale, Role, User

    client, state = api_for_user
    current_point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    target_point = PointOfSale(
        id=uuid4(),
        name="Thiès",
        city="Thiès",
        country_code="SN",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        country_code="SN",
        city="Dakar",
        address="Rue 1",
    )
    assignment = PointAgent(
        point_id=current_point.id,
        agent_id=agent.id,
        point=current_point,
        agent=agent,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([agent, target_point, assignment, uuid4()])
    state["session"] = session
    state["user"] = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )

    response = client.post(
        "/api/admin/point-agents/reassign",
        json={
            "current_point_id": str(current_point.id),
            "point_id": str(target_point.id),
            "agent_id": str(agent.id),
            "reason": "Réorganisation des équipes",
        },
    )

    assert response.status_code == 409
    assert "clôturer sa session de caisse" in response.json()["detail"]
    assert assignment.ended_at is None
    assert not session.committed


def test_admin_cannot_assign_chad_agent_to_senegal_point(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import PointOfSale, Role, User

    client, state = api_for_user
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Agent Tchadien",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        country_code="TD",
        city="N'Djamena",
        address="Rue 1",
    )
    session = QueueSession([point, agent])
    state["session"] = session
    state["user"] = User(
        id=uuid4(),
        full_name="Admin",
        phone="+221770000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )

    response = client.post(
        "/api/admin/point-agents",
        json={"point_id": str(point.id), "agent_id": str(agent.id)},
    )

    assert response.status_code == 409
    assert "situé dans son pays" in response.json()["detail"]
    assert not session.committed
    assert session.added == []


def test_admin_cannot_reassign_agent_to_a_point_in_another_country(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import PointAgent, PointOfSale, Role, User

    client, state = api_for_user
    current_point = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    target_point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Agent Tchadien",
        phone="+235660000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        country_code="TD",
        city="N'Djamena",
        address="Rue 1",
    )
    assignment = PointAgent(
        point_id=current_point.id,
        agent_id=agent.id,
        point=current_point,
        agent=agent,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([agent, target_point, assignment])
    state["session"] = session
    state["user"] = User(
        id=uuid4(),
        full_name="Admin",
        phone="+221770000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )

    response = client.post(
        "/api/admin/point-agents/reassign",
        json={
            "current_point_id": str(current_point.id),
            "point_id": str(target_point.id),
            "agent_id": str(agent.id),
            "reason": "Réorganisation des équipes",
        },
    )

    assert response.status_code == 409
    assert "situé dans son pays" in response.json()["detail"]
    assert assignment.ended_at is None
    assert not session.committed


def test_agent_operation_list_does_not_expose_qr_reference(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=operation.recorded_by,
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["user"] = agent
    state["session"] = AgentOperationListSession(agent.id, operation)

    response = client.get("/api/agent/operations")

    assert response.status_code == 200
    assert response.json()["items"][0]["qr_reference"] is None


def test_agent_receipt_requires_a_current_point_assignment(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Former Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    class FormerAgentReceiptSession:
        async def scalar(self, statement):
            statement_text = str(statement)
            assert "point_agents.ended_at IS NULL" in statement_text
            return None

    state["user"] = agent
    state["session"] = FormerAgentReceiptSession()

    response = client.get(f"/api/agent/operations/{operation.id}/receipt")

    assert response.status_code == 404


def test_destination_agent_receipt_hides_qr_reference(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    class DestinationReceiptSession:
        calls = 0

        async def scalar(self, statement):
            self.calls += 1
            statement_text = str(statement)
            parameters = statement.compile().params.values()
            if self.calls == 1:
                assert "point_agents.ended_at IS NULL" in statement_text
                return operation.destination_point_id
            assert operation.id in parameters
            assert "operations.destination_point_id =" in statement_text
            return operation

    state["user"] = agent
    state["session"] = DestinationReceiptSession()

    response = client.get(f"/api/agent/operations/{operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["qr_reference"] is None


def test_source_agent_receipt_keeps_qr_reference_for_customer_receipt(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Source Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    class SourceReceiptSession:
        calls = 0

        async def scalar(self, statement):
            self.calls += 1
            if self.calls == 1:
                assert "point_agents.ended_at IS NULL" in str(statement)
                return operation.source_point_id
            return operation

    state["user"] = agent
    state["session"] = SourceReceiptSession()

    response = client.get(f"/api/agent/operations/{operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["qr_reference"] == operation.receipt.qr_reference


def test_agent_cannot_preview_another_agents_cash_session(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Former Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    class UnassignedCashSessionLookup:
        async def scalar(self, statement):
            statement_text = str(statement)
            assert "cash_sessions.opened_by" in statement_text
            assert "cash_sessions.closed_at IS NULL" in statement_text
            assert "point_agents" not in statement_text
            return None

    state["user"] = agent
    state["session"] = UnassignedCashSessionLookup()

    response = client.get(f"/api/agent/cash-sessions/{uuid4()}/preview")

    assert response.status_code == 404


def test_agent_can_preview_owned_cash_session_after_reassignment(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import CashSession, PointOfSale, Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Former Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("100.00"),
        opening_expected_balance=None,
        opening_variance=Decimal("0.00"),
        opened_at=datetime.now(timezone.utc),
        point=point,
        opener=agent,
        adjustments=[],
    )

    class CashSessionPreviewLookup(QueueSession):
        calls = 0

        async def scalar(self, statement):
            self.calls += 1
            if self.calls == 5:
                statement_text = str(statement)
                parameters = statement.compile().params.values()
                assert point.id in parameters
                assert "paid" in parameters
                assert "wave" in parameters
                assert "operations.paid_at >=" in statement_text
                assert "operations.payout_method =" in statement_text
            return await super().scalar(statement)

    state["user"] = agent
    state["session"] = CashSessionPreviewLookup(
        [
            cash_session,
            Decimal("25.00"),
            Decimal("10.00"),
            Decimal("0.00"),
            Decimal("350.00"),
        ]
    )

    response = client.get(
        f"/api/agent/cash-sessions/{cash_session.id}/preview"
    )

    assert response.status_code == 200
    assert response.json()["theoretical_balance"] == "115.00"
    assert response.json()["wave_payouts"] == "350.00"


def test_agent_can_load_only_their_open_cash_session_after_reassignment(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import CashSession, PointOfSale, Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Former Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("100.00"),
        opening_expected_balance=None,
        opening_variance=Decimal("0.00"),
        opened_at=datetime.now(timezone.utc),
        point=point,
        opener=agent,
        adjustments=[],
    )
    state["user"] = agent
    state["session"] = QueueSession(
        [None, cash_session, Decimal("0.00"), Decimal("0.00"), Decimal("0.00")]
    )

    response = client.get(
        f"/api/agent/cash-sessions?point_id={point.id}"
    )

    assert response.status_code == 200
    assert response.json()["active_session"]["id"] == str(cash_session.id)
    assert response.json()["last_closed_session"] is None
    assert response.json()["history"] == []


def test_agent_can_find_open_cash_sessions_from_former_assignments(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import CashSession, PointOfSale, Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Former Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("100.00"),
        opening_expected_balance=None,
        opening_variance=Decimal("0.00"),
        opened_at=datetime.now(timezone.utc),
        point=point,
        opener=agent,
        adjustments=[],
    )

    class OpenCashSessionsLookup:
        async def scalars(self, statement):
            statement_text = str(statement)
            parameters = statement.compile().params.values()
            assert agent.id in parameters
            assert "cash_sessions.opened_by" in statement_text
            assert "cash_sessions.closed_at IS NULL" in statement_text
            return [cash_session]

        async def execute(self, _statement):
            class EmptyRows:
                def all(self):
                    return []

            return EmptyRows()

    state["user"] = agent
    state["session"] = OpenCashSessionsLookup()

    response = client.get("/api/agent/cash-sessions/opened-by-me")

    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [str(cash_session.id)]
    assert response.json()[0]["point"]["id"] == str(point.id)


def test_agent_cannot_replenish_an_unassigned_cash_session(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Former Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )

    class UnassignedCashSessionLookup:
        async def scalar(self, statement):
            statement_text = str(statement)
            assert "point_agents.ended_at IS NULL" in statement_text
            return None

    state["user"] = agent
    state["session"] = UnassignedCashSessionLookup()

    response = client.post(
        f"/api/agent/cash-sessions/{uuid4()}/replenishments",
        json={"amount": "1000.00", "reason": "Fonds de caisse"},
    )

    assert response.status_code == 409


def test_agent_can_retry_the_same_deposit_without_creating_a_duplicate(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=operation.recorded_by,
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    session = QueueSession([operation])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        "/api/agent/operations",
        headers={"Idempotency-Key": str(operation.request_key)},
        json={
            "sender_name": operation.sender_name,
            "sender_phone": operation.sender_phone,
            "recipient_name": operation.recipient_name,
            "recipient_phone": operation.recipient_phone,
            "amount_sent": str(operation.amount_sent),
            "sender_pays_fee": False,
            "source_point_id": str(operation.source_point_id),
            "destination_point_id": str(operation.destination_point_id),
        },
    )

    assert response.status_code == 201
    assert response.json()["id"] == str(operation.id)
    assert session.added == []
    assert not session.committed


def test_agent_cannot_change_fee_payer_when_reusing_deposit_key(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=operation.recorded_by,
        full_name="Test Agent",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    session = QueueSession([operation])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        "/api/agent/operations",
        headers={"Idempotency-Key": str(operation.request_key)},
        json={
            "sender_name": operation.sender_name,
            "sender_phone": operation.sender_phone,
            "recipient_name": operation.recipient_name,
            "recipient_phone": operation.recipient_phone,
            "amount_sent": str(operation.amount_sent),
            "sender_pays_fee": True,
            "source_point_id": str(operation.source_point_id),
            "destination_point_id": str(operation.destination_point_id),
        },
    )

    assert response.status_code == 409
    assert session.added == []
    assert not session.committed


def test_agent_cannot_confirm_a_payout_twice(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    operation.status = "paid"
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    session = QueueSession([operation])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": operation.receipt.qr_reference,
            "recipient_signature_data_url": build_signature_data_url(),
        },
    )

    assert response.status_code == 409
    assert not session.committed


def test_cash_payout_requires_a_qr_reference(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    state["user"] = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["session"] = QueueSession([])

    response = client.post(
        f"/api/agent/operations/{uuid4()}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
        },
    )

    assert response.status_code == 422
    errors = [item["msg"] for item in response.json()["detail"]]
    assert any("QR du bénéficiaire" in message for message in errors)


def test_cash_payout_requires_a_beneficiary_signature(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    state["user"] = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["session"] = QueueSession([])

    response = client.post(
        f"/api/agent/operations/{uuid4()}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": "a-valid-length-qr-reference-123",
        },
    )

    assert response.status_code == 422
    assert "signature du bénéficiaire" in response.json()["detail"][0]["msg"]


def test_cash_payout_rejects_an_invalid_signature_image(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    state["user"] = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["session"] = QueueSession([])

    response = client.post(
        f"/api/agent/operations/{uuid4()}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": "a-valid-length-qr-reference-123",
            "recipient_signature_data_url": f"data:image/png;base64,{'!' * 120}",
        },
    )

    assert response.status_code == 422
    assert any(
        "image PNG valide" in item["msg"]
        for item in response.json()["detail"]
    )


def test_cash_payout_rejects_a_qr_from_another_transfer(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([operation, assignment])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": "different-transfer-reference",
            "recipient_signature_data_url": build_signature_data_url(),
        },
    )

    assert response.status_code == 409
    assert "QR scanné ne correspond pas" in response.json()["detail"]
    assert operation.status == "awaiting_payout"
    assert not session.committed


@pytest.mark.parametrize(
    "reference",
    ["test-receipt-reference", "TT-TEST-1"],
    ids=["qr-reference", "printed-receipt-number"],
)
def test_agent_can_find_transfer_by_qr_at_an_assigned_destination(
    api_for_user: tuple[TestClient, object],
    reference: str,
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["user"] = agent
    state["session"] = QrLookupSession(operation, agent.id, reference)

    response = client.post(
        "/api/agent/operations/scan",
        json={"reference": reference},
    )

    assert response.status_code == 200
    assert response.json()["id"] == str(operation.id)
    assert response.json()["status"] == "awaiting_payout"
    assert response.json()["recipient_phone"] == operation.recipient_phone
    assert response.json()["qr_verified"] is (reference == operation.receipt.qr_reference)


def test_agent_pending_transfer_list_exposes_recipient_phone_for_invitation(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["user"] = agent
    state["session"] = AgentOperationListSession(agent.id, operation)

    response = client.get("/api/agent/operations")

    assert response.status_code == 200
    assert response.json()["items"][0]["recipient_phone"] == operation.recipient_phone


def test_agent_qr_scan_does_not_reveal_transfers_for_unassigned_points(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Unassigned Agent",
        phone="+235660000002",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["user"] = agent
    state["session"] = QrLookupSession(None, agent.id, operation.receipt.qr_reference)

    response = client.post(
        "/api/agent/operations/scan",
        json={"reference": operation.receipt.qr_reference},
    )

    assert response.status_code == 404
    assert not state["session"].result


def test_agent_qr_scan_rejects_blank_reference(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    state["user"] = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+235660000003",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["session"] = QueueSession([])

    response = client.post("/api/agent/operations/scan", json={"reference": "  "})

    assert response.status_code == 422


def test_agent_can_download_receipt_with_transfer_contacts(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Source Agent",
        phone="+221770000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["user"] = agent

    class SourceReceiptLookupSession:
        calls = 0

        async def scalar(self, statement):
            self.calls += 1
            parameters = statement.compile().params.values()
            statement_text = str(statement)
            if self.calls == 1:
                assert agent.id in parameters
                assert "point_agents.ended_at IS NULL" in statement_text
                return operation.source_point_id
            assert operation.id in parameters
            assert "operations.source_point_id =" in statement_text
            assert "operations.destination_point_id =" in statement_text
            return operation

    state["session"] = SourceReceiptLookupSession()

    response = client.get(f"/api/agent/operations/{operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["sender_phone"] == operation.sender_phone
    assert response.json()["recipient_phone"] == operation.recipient_phone
    assert response.json()["qr_reference"] == operation.receipt.qr_reference


def test_client_can_download_receipt_only_after_payment(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    operation.status = "paid"
    operation.paid_at = datetime.now(timezone.utc)
    operation.payout_method = "cash"
    operation.receipt.recipient_signature_data_url = build_signature_data_url()
    recipient = User(
        id=uuid4(),
        full_name="Recipient Test",
        phone=operation.recipient_phone,
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
    )
    state["user"] = recipient
    state["session"] = ReceiptLookupSession(
        operation,
        [operation.id, recipient.phone],
        ["recipient_phone"],
    )

    response = client.get(f"/api/client/transfers/{operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["status"] == "paid"
    assert response.json()["sender_phone"] == operation.sender_phone
    assert response.json()["recipient_phone"] == operation.recipient_phone
    assert (
        response.json()["recipient_signature_data_url"]
        == build_signature_data_url()
    )


def test_client_can_generate_deposit_receipt_before_payment(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    recipient = User(
        id=uuid4(),
        full_name="Recipient Test",
        phone=operation.recipient_phone,
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
    )
    state["user"] = recipient
    state["session"] = ReceiptLookupSession(
        operation,
        [operation.id, recipient.phone],
        ["recipient_phone"],
    )

    response = client.get(f"/api/client/transfers/{operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["status"] == "awaiting_payout"


def test_sender_can_generate_transfer_receipt(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    sender = User(
        id=uuid4(),
        full_name="Sender Test",
        phone=operation.sender_phone,
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
    )
    state["user"] = sender
    state["session"] = ReceiptLookupSession(
        operation,
        [operation.id, sender.phone],
        ["operations.sender_phone", "operations.recipient_phone"],
    )

    response = client.get(f"/api/client/transfers/{operation.id}/receipt")

    assert response.status_code == 200
    assert response.json()["sender_phone"] == sender.phone


def test_destination_agent_can_confirm_payout_after_verification(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import AuditEvent, CashSession, OperationEvent, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000001",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=operation.destination_point_id,
        currency="XAF",
        opened_by=agent.id,
        opening_balance=Decimal("2000.00"),
    )
    session = QueueSession(
        [operation, assignment, cash_session, Decimal("0"), Decimal("0"), Decimal("0")]
    )
    state["user"] = agent
    state["session"] = session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": operation.receipt.qr_reference,
            "recipient_signature_data_url": build_signature_data_url(),
        },
    )

    assert response.status_code == 200
    assert response.json()["status"] == "paid"
    assert operation.paid_by == agent.id
    assert session.committed
    assert len(session.added) == 2
    event = next(item for item in session.added if isinstance(item, OperationEvent))
    assert isinstance(event, OperationEvent)
    assert event.operation_id == operation.id
    assert event.actor_id == agent.id
    assert event.event_type == "payout_confirmed"
    audit_event = next(item for item in session.added if isinstance(item, AuditEvent))
    assert audit_event.action == "identity_visually_verified"
    assert audit_event.details["identity_visually_verified"] is True
    assert audit_event.details["qr_reference_verified"] is True
    assert operation.payout_method == "cash"
    assert operation.payout_fee_amount == Decimal("0.00")
    assert operation.payout_cash_session_id == cash_session.id
    assert (
        operation.receipt.recipient_signature_data_url
        == build_signature_data_url()
    )


def test_agent_can_replenish_owned_cash_session(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import (
        AuditEvent,
        CashSession,
        CashSessionAdjustment,
        PointOfSale,
        Role,
        User,
    )

    client, state = api_for_user
    agent = User(
        id=uuid4(),
        full_name="Cash Agent",
        phone="+221770000004",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=point.id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("0.00"),
        opening_variance=Decimal("0.00"),
        opened_at=datetime.now(timezone.utc),
        point=point,
        opener=agent,
        adjustments=[],
    )
    queue_session = QueueSession(
        [cash_session, Decimal("0.00"), Decimal("0.00"), Decimal("0.00")]
    )
    state["user"] = agent
    state["session"] = queue_session

    response = client.post(
        f"/api/agent/cash-sessions/{cash_session.id}/replenishments",
        json={"amount": "1500.00", "reason": "Fonds remis par l’administrateur"},
    )

    assert response.status_code == 200
    assert response.json()["adjustments"][0]["direction"] == "in"
    assert response.json()["adjustments"][0]["amount"] == "1500.00"
    assert response.json()["cash_payouts"] == "0.00"
    adjustment = next(
        item
        for item in cash_session.adjustments
        if isinstance(item, CashSessionAdjustment)
    )
    assert adjustment.recorded_by == agent.id
    audit = next(item for item in queue_session.added if isinstance(item, AuditEvent))
    assert audit.action == "cash_session_replenished"
    assert audit.details["amount"] == "1500.00"
    assert queue_session.committed


def test_agent_can_pay_cash_after_replenishing_the_session(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, CashSessionAdjustment, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000005",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=operation.destination_point_id,
        currency="XAF",
        opened_by=agent.id,
        opening_balance=Decimal("0.00"),
        adjustments=[
            CashSessionAdjustment(
                id=uuid4(),
                cash_session_id=uuid4(),
                direction="in",
                amount=Decimal("1500.00"),
                reason="Approvisionnement",
                recorded_by=agent.id,
                created_at=datetime.now(timezone.utc),
            )
        ],
    )
    cash_session.adjustments[0].cash_session_id = cash_session.id
    queue_session = QueueSession(
        [operation, assignment, cash_session, Decimal("0"), Decimal("0"), Decimal("0")]
    )
    state["user"] = agent
    state["session"] = queue_session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": operation.receipt.qr_reference,
            "recipient_signature_data_url": build_signature_data_url(),
        },
    )

    assert response.status_code == 200
    assert response.json()["status"] == "paid"
    assert queue_session.committed


def test_agent_cannot_pay_cash_above_available_balance(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000006",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=operation.destination_point_id,
        currency="XAF",
        opened_by=agent.id,
        opening_balance=Decimal("0.00"),
    )
    queue_session = QueueSession(
        [operation, assignment, cash_session, Decimal("0"), Decimal("0"), Decimal("0")]
    )
    state["user"] = agent
    state["session"] = queue_session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": operation.receipt.qr_reference,
            "recipient_signature_data_url": build_signature_data_url(),
        },
    )

    assert response.status_code == 409
    assert "Fonds de caisse insuffisants" in response.json()["detail"]
    assert "1470.00 XAF requis" in response.json()["detail"]
    assert operation.status == "awaiting_payout"
    assert not queue_session.committed


def test_agent_cannot_pay_cash_from_another_agents_open_session(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Relief Agent",
        phone="+235660000093",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=operation.destination_point_id,
        currency="XAF",
        opened_by=uuid4(),
        opening_balance=Decimal("500.00"),
    )
    queue_session = QueueSession([operation, assignment, cash_session])
    state["user"] = agent
    state["session"] = queue_session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "cash",
            "qr_reference": operation.receipt.qr_reference,
            "recipient_signature_data_url": build_signature_data_url(),
        },
    )

    assert response.status_code == 409
    assert "autre agent" in response.json()["detail"]
    assert operation.status == "awaiting_payout"
    assert not queue_session.committed


def test_source_agent_confirms_physical_refund_and_debits_cash(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import AuditEvent, CashSession, OperationEvent, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    operation.status = "cancelled_pending_refund"
    operation.cancelled_by = uuid4()
    operation.cancelled_at = datetime.now(timezone.utc)
    operation.cancellation_reason = "Demande du client"
    operation.refund_amount = Decimal("1000.00")
    agent = User(
        id=uuid4(),
        full_name="Source Agent",
        phone="+221770000002",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.source_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=operation.source_point_id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("2000.00"),
    )
    session = QueueSession(
        [operation, assignment, cash_session, Decimal("0"), Decimal("0"), Decimal("0")]
    )
    state["user"] = agent
    state["session"] = session

    response = client.post(
        f"/api/agent/operations/{operation.id}/refund",
        json={"amount": "1000.00", "refund_confirmed": True},
    )

    assert response.status_code == 200
    assert response.json()["status"] == "cancelled_refunded"
    assert response.json()["refunded_by"]["id"] == str(agent.id)
    assert response.json()["refund_amount"] == "1000.00"
    assert operation.refunded_by == agent.id
    assert operation.refunded_at is not None
    assert operation.refund_cash_session_id == cash_session.id
    assert session.committed
    event = next(item for item in session.added if isinstance(item, OperationEvent))
    audit = next(item for item in session.added if isinstance(item, AuditEvent))
    assert event.event_type == "refund_confirmed"
    assert audit.details["amount"] == "1000.00"


def test_source_agent_cannot_refund_more_than_available_cash(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import CashSession, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    operation.status = "cancelled_pending_refund"
    operation.refund_amount = Decimal("1000.00")
    agent = User(
        id=uuid4(),
        full_name="Source Agent",
        phone="+221770000007",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.source_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    cash_session = CashSession(
        id=uuid4(),
        point_id=operation.source_point_id,
        currency="XOF",
        opened_by=agent.id,
        opening_balance=Decimal("0.00"),
    )
    queue_session = QueueSession(
        [operation, assignment, cash_session, Decimal("0"), Decimal("0"), Decimal("0")]
    )
    state["user"] = agent
    state["session"] = queue_session

    response = client.post(
        f"/api/agent/operations/{operation.id}/refund",
        json={"amount": "1000.00", "refund_confirmed": True},
    )

    assert response.status_code == 409
    assert "Fonds de caisse insuffisants" in response.json()["detail"]
    assert operation.status == "cancelled_pending_refund"
    assert not queue_session.committed


def test_agent_cannot_confirm_a_refund_without_physical_confirmation_or_exact_amount(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    operation.status = "cancelled_pending_refund"
    operation.refund_amount = Decimal("1000.00")
    agent = User(
        id=uuid4(),
        full_name="Source Agent",
        phone="+221770000002",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.source_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([operation, assignment])
    state["user"] = agent
    state["session"] = session

    unconfirmed = client.post(
        f"/api/agent/operations/{operation.id}/refund",
        json={"amount": "1000.00", "refund_confirmed": False},
    )
    wrong_amount = client.post(
        f"/api/agent/operations/{operation.id}/refund",
        json={"amount": "999.00", "refund_confirmed": True},
    )

    assert unconfirmed.status_code == 422
    assert wrong_amount.status_code == 409
    assert operation.status == "cancelled_pending_refund"
    assert not session.committed
    assert session.added == []


def test_destination_agent_records_manual_wave_payout_and_net_amount(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import OperationEvent, PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    operation.source_country = "TD"
    operation.destination_country = "SN"
    operation.source_currency = "XAF"
    operation.destination_currency = "XOF"
    operation.source_point.country_code = "TD"
    operation.destination_point.country_code = "SN"
    operation.amount_sent = Decimal("5000.00")
    operation.fee_rate = Decimal("0.07")
    operation.exchange_rate = Decimal("1")
    operation.fee_amount = Decimal("350.00")
    operation.amount_to_receive = Decimal("4650.00")
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+221770000002",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([operation, assignment])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "wave",
            "payout_reference": "WV-20261202-001",
        },
    )

    assert response.status_code == 200
    assert response.json()["payout_method"] == "wave"
    assert response.json()["payout_reference"] == "WV-20261202-001"
    assert response.json()["payout_fee_amount"] == "50.00"
    assert response.json()["amount_to_receive"] == "4600.00"
    assert operation.status == "paid"
    assert session.committed
    event = session.added[0]
    assert isinstance(event, OperationEvent)
    assert "WV-20261202-001" in (event.reason or "")


def test_wave_payout_requires_reference(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    state["user"] = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+221770000003",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    state["session"] = QueueSession([])

    response = client.post(
        f"/api/agent/operations/{uuid4()}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "wave",
            "payout_reference": "  ",
        },
    )

    assert response.status_code == 422


def test_wave_payout_is_rejected_outside_chad_to_senegal(
    api_for_user: tuple[TestClient, object],
) -> None:
    from app.models import PointAgent, Role, User

    client, state = api_for_user
    operation = build_test_operation()
    agent = User(
        id=uuid4(),
        full_name="Destination Agent",
        phone="+235660000004",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
    )
    assignment = PointAgent(
        point_id=operation.destination_point_id,
        agent_id=agent.id,
        assigned_at=datetime.now(timezone.utc),
    )
    session = QueueSession([operation, assignment])
    state["user"] = agent
    state["session"] = session

    response = client.post(
        f"/api/agent/operations/{operation.id}/payout",
        json={
            "identity_and_payout_confirmed": True,
            "payout_method": "wave",
            "payout_reference": "WV-12345",
        },
    )

    assert response.status_code == 422
    assert operation.status == "awaiting_payout"
    assert not session.committed


def test_recipient_invite_exposes_qr_only_while_payout_is_pending(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    client, state = api_for_user
    operation = build_test_operation()
    state["session"] = ReceiptLookupSession(
        operation,
        ["test-receipt-reference"],
        ["receipts.qr_reference"],
    )

    pending = client.get("/api/public/invites/test-receipt-reference")

    assert pending.status_code == 200
    assert pending.json()["qr_reference"] == "test-receipt-reference"
    assert pending.json()["sender_name"] == operation.sender_name
    assert pending.json()["amount_sent"] == "1000.00"
    assert pending.json()["source_point_name"] == operation.source_point.name
    assert pending.json()["recipient_phone"] == operation.recipient_phone
    assert pending.headers["cache-control"] == "no-store"
    assert pending.headers["x-robots-tag"] == "noindex, nofollow"

    operation.status = "paid"
    operation.payout_method = "wave"
    operation.payout_reference = "WV-12345"
    state["session"] = ReceiptLookupSession(
        operation,
        ["test-receipt-reference"],
        ["receipts.qr_reference"],
    )
    paid = client.get("/api/public/invites/test-receipt-reference")

    assert paid.status_code == 200
    assert paid.json()["qr_reference"] is None
    assert paid.json()["payout_reference"] == "WV-12345"


def test_recipient_can_create_client_account_from_pending_invite(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    from app.models import Role, User

    client, state = api_for_user
    operation = build_test_operation()
    role = Role(id=uuid4(), name="client", permissions=[])
    session = QueueSession([operation, None, role])
    state["session"] = session

    response = client.post(
        "/api/public/invites/test-receipt-reference/account",
        json={
            "full_name": "  Nom corrigé  ",
            "password": "Secure-client-password-123",
        },
    )

    assert response.status_code == 201
    assert response.json()["user"]["full_name"] == "Nom corrigé"
    assert response.json()["user"]["phone"] == operation.recipient_phone
    assert response.json()["user"]["role"] == "client"
    assert "httponly" in response.headers["set-cookie"].lower()
    created_user = next(item for item in session.added if isinstance(item, User))
    assert created_user.password_hash != "Secure-client-password-123"
    assert session.committed


def test_recipient_invite_cannot_create_account_after_payout(
    api_for_user: tuple[TestClient, dict[str, object]],
) -> None:
    client, state = api_for_user
    operation = build_test_operation()
    operation.status = "paid"
    state["session"] = QueueSession([operation])

    response = client.post(
        "/api/public/invites/test-receipt-reference/account",
        json={
            "full_name": "Nom du bénéficiaire",
            "password": "Secure-client-password-123",
        },
    )

    assert response.status_code == 409
