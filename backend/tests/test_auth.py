from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient


class FakeSession:
    def __init__(self, user, roles) -> None:
        self.user = user
        self.roles = roles
        self.added = []

    async def scalar(self, statement):
        if "FROM roles" in str(statement):
            role_name = statement.compile().params["name_1"]
            return self.roles.get(role_name)
        return self.user

    def add(self, instance) -> None:
        if instance.id is None:
            instance.id = uuid4()
        self.added.append(instance)

    async def flush(self) -> None:
        return None

    async def commit(self) -> None:
        return None

    async def rollback(self) -> None:
        return None


class ClientListSession:
    def __init__(self, current_user, clients) -> None:
        self.current_user = current_user
        self.clients = clients

    async def scalar(self, statement):
        return self.current_user

    async def scalars(self, statement):
        assert "client" in statement.compile().params.values()
        return self.clients


class AdminAccountSession:
    def __init__(self, admin, accounts, assignment=None, open_session=None) -> None:
        self.admin = admin
        self.accounts = accounts
        self.assignment = assignment
        self.open_session = open_session
        self.added = []
        self.committed = False

    async def scalar(self, statement):
        statement_text = str(statement)
        if "point_agents" in statement_text:
            return self.assignment
        if "cash_sessions" in statement_text:
            return self.open_session
        parameters = statement.compile().params.values()
        if "count(" in statement_text.lower():
            return sum(
                account.status == "active" and account.role.name == "admin"
                for account in self.accounts
            )
        if "FROM roles" in statement_text:
            from app.models import Role

            role_name = statement.compile().params["name_1"]
            return next(
                (
                    account.role
                    for account in [self.admin, *self.accounts]
                    if account.role.name == role_name
                ),
                Role(id=uuid4(), name=role_name, permissions=[]),
            )
        if self.admin.id in parameters:
            return self.admin
        return next(
            (account for account in self.accounts if account.id in parameters),
            None,
        )

    async def scalars(self, statement):
        return self.accounts

    def add(self, instance) -> None:
        self.added.append(instance)

    async def commit(self) -> None:
        self.committed = True

    async def rollback(self) -> None:
        return None


@pytest.fixture
def auth_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[TestClient]:
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+asyncpg://postgres:postgres@localhost:5432/t_transfert",
    )
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-authentication-only")

    from app.database import get_db
    from app.main import app
    from app.models import Role, User
    from app.security import hash_password

    current_role = Role(id=uuid4(), name="admin", permissions=[])
    roles = {
        role_name: Role(id=uuid4(), name=role_name, permissions=[])
        for role_name in ("admin", "agent", "client")
    }
    user = User(
        id=uuid4(),
        full_name="Test Account",
        phone="+221770000000",
        password_hash=hash_password("Secure-test-password-123"),
        role=current_role,
        status="active",
    )
    session = FakeSession(user, roles)

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.pop(get_db, None)


def test_login_session_and_csrf_logout(auth_client: TestClient) -> None:
    response = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221 77 000 00 00", "password": "Secure-test-password-123"},
    )

    assert response.status_code == 200
    assert response.json()["user"]["role"] == "admin"
    assert "httponly" in response.headers["set-cookie"].lower()
    csrf_token = response.json()["csrf_token"]

    session = auth_client.get("/api/auth/me")
    assert session.status_code == 200
    assert session.json()["user"]["phone"] == "+221770000000"

    logout = auth_client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_token})
    assert logout.status_code == 204
    assert auth_client.get("/api/auth/me").status_code == 401


def test_admin_account_patch_cors_preflight_is_allowed(auth_client: TestClient) -> None:
    response = auth_client.options(
        "/api/admin/users/00000000-0000-0000-0000-000000000001",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": "content-type,x-csrf-token",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_short_login_password_uses_generic_error(auth_client: TestClient) -> None:
    response = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "short"},
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Téléphone ou mot de passe incorrect."}


def test_user_can_update_own_name_without_changing_phone(auth_client: TestClient) -> None:
    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    response = auth_client.patch(
        "/api/auth/profile",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={"full_name": "Nom modifié", "phone": "+235660000099"},
    )

    assert response.status_code == 200
    assert response.json()["full_name"] == "Nom modifié"
    assert response.json()["phone"] == "+221770000000"


def test_password_change_requires_current_password_and_revokes_old_session(
    auth_client: TestClient,
) -> None:
    from app.security import AUTH_COOKIE_NAME

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    old_token = auth_client.cookies.get(AUTH_COOKIE_NAME)
    invalid_attempt = auth_client.post(
        "/api/auth/change-password",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={
            "current_password": "incorrect-current-password",
            "new_password": "Another-secure-password-456",
        },
    )
    assert invalid_attempt.status_code == 400

    changed = auth_client.post(
        "/api/auth/change-password",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={
            "current_password": "Secure-test-password-123",
            "new_password": "Another-secure-password-456",
        },
    )

    assert changed.status_code == 200
    assert auth_client.get("/api/auth/me").status_code == 200
    auth_client.cookies.set(AUTH_COOKIE_NAME, old_token)
    assert auth_client.get("/api/auth/me").status_code == 401


def test_admin_cannot_reset_own_password_from_account_management(
    auth_client: TestClient,
) -> None:
    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    user_id = auth_client.get("/api/auth/me").json()["user"]["id"]
    response = auth_client.patch(
        f"/api/admin/users/{user_id}",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={
            "full_name": "Test Account",
            "phone": "+221770000000",
            "password": "Another-secure-password-456",
        },
    )

    assert response.status_code == 422


def test_admin_can_list_and_update_another_account(auth_client: TestClient) -> None:
    from uuid import UUID

    from app.database import get_db
    from app.main import app
    from app.models import Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin_id = UUID(auth_client.get("/api/auth/me").json()["user"]["id"])
    admin = User(
        id=admin_id,
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
        auth_version=0,
    )
    account = User(
        id=uuid4(),
        full_name="Ancien nom",
        phone="+235660000010",
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
        auth_version=0,
    )
    session = AdminAccountSession(admin, [admin, account])

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        listed = auth_client.get("/api/admin/users")
        updated = auth_client.patch(
            f"/api/admin/users/{account.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": "Nouveau nom",
                "phone": "+235660000011",
                "password": "Another-secure-password-456",
            },
        )
        verified_update = auth_client.patch(
            f"/api/admin/users/{account.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": "Nouveau nom",
                "phone": "+235660000011",
                "phone_verified": True,
                "password": "Another-secure-password-456",
            },
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert listed.status_code == 200
    assert {user["role"] for user in listed.json()} == {"admin", "client"}
    assert updated.status_code == 422
    assert verified_update.status_code == 200
    assert verified_update.json()["full_name"] == "Nouveau nom"
    assert verified_update.json()["phone"] == "+235660000011"
    assert account.auth_version == 1
    assert account.role.name == "client"


def test_admin_can_change_client_to_agent_with_location(auth_client: TestClient) -> None:
    from uuid import UUID

    from app.database import get_db
    from app.main import app
    from app.models import Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin_id = UUID(auth_client.get("/api/auth/me").json()["user"]["id"])
    admin = User(
        id=admin_id,
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
        auth_version=0,
    )
    account = User(
        id=uuid4(),
        full_name="Client",
        phone="+235660000014",
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
        auth_version=0,
    )
    session = AdminAccountSession(admin, [admin, account])

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        response = auth_client.patch(
            f"/api/admin/users/{account.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": account.full_name,
                "phone": account.phone,
                "role": "agent",
                "address": "Rue 1",
                "country_code": "SN",
                "city": "Dakar",
            },
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json()["role"] == "agent"
    assert account.role.name == "agent"
    assert account.country_code == "SN"
    assert account.auth_version == 1


def test_admin_cannot_remove_agent_role_with_active_assignment(
    auth_client: TestClient,
) -> None:
    from uuid import UUID

    from app.database import get_db
    from app.main import app
    from app.models import PointAgent, PointOfSale, Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin_id = UUID(auth_client.get("/api/auth/me").json()["user"]["id"])
    admin = User(
        id=admin_id,
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
        auth_version=0,
    )
    point = PointOfSale(
        id=uuid4(),
        name="Dakar",
        city="Dakar",
        country_code="SN",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Agent",
        phone="+221770000015",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        auth_version=0,
        address="Rue 1",
        country_code="SN",
        city="Dakar",
    )
    assignment = PointAgent(
        point_id=point.id,
        agent_id=agent.id,
        point=point,
        agent=agent,
    )
    session = AdminAccountSession(admin, [admin, agent], assignment)

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        response = auth_client.patch(
            f"/api/admin/users/{agent.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": agent.full_name,
                "phone": agent.phone,
                "role": "client",
            },
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 409
    assert "Terminez l’affectation actuelle" in response.json()["detail"]
    assert agent.role.name == "agent"
    assert not session.committed


def test_admin_can_update_agent_residential_location(auth_client: TestClient) -> None:
    from uuid import UUID

    from app.database import get_db
    from app.main import app
    from app.models import Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin_id = UUID(auth_client.get("/api/auth/me").json()["user"]["id"])
    admin = User(
        id=admin_id,
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
        auth_version=0,
    )
    agent = User(
        id=uuid4(),
        full_name="Agent",
        phone="+235660000012",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        auth_version=0,
        address="Ancienne adresse",
        country_code="TD",
        city="N'Djamena",
    )
    session = AdminAccountSession(admin, [admin, agent])

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        response = auth_client.patch(
            f"/api/admin/users/{agent.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": "Agent modifié",
                "phone": agent.phone,
                "address": "Avenue Charles de Gaulle",
                "country_code": "SN",
                "city": "Dakar",
            },
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json()["address"] == "Avenue Charles de Gaulle"
    assert response.json()["country_code"] == "SN"
    assert response.json()["city"] == "Dakar"


def test_admin_country_change_ends_assignment_before_reassignment(
    auth_client: TestClient,
) -> None:
    from uuid import UUID

    from app.database import get_db
    from app.main import app
    from app.models import PointAgent, PointOfSale, Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin_id = UUID(auth_client.get("/api/auth/me").json()["user"]["id"])
    admin = User(
        id=admin_id,
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
        auth_version=0,
    )
    point = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Agent",
        phone="+235660000013",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        auth_version=0,
        address="Rue 1",
        country_code="TD",
        city="N'Djamena",
    )
    assignment = PointAgent(
        point_id=point.id,
        agent_id=agent.id,
        point=point,
        agent=agent,
        assigned_at=datetime.now(timezone.utc) - timedelta(minutes=5),
    )
    session = AdminAccountSession(admin, [admin, agent], assignment)

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        response = auth_client.patch(
            f"/api/admin/users/{agent.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": agent.full_name,
                "phone": agent.phone,
                "address": "Avenue Charles de Gaulle",
                "country_code": "SN",
                "city": "Dakar",
            },
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json()["assignment_ended"] is True
    assert response.json()["country_code"] == "SN"
    assert agent.country_code == "SN"
    assert assignment.ended_at is not None
    assert session.committed


def test_admin_country_change_requires_closed_cash_session(
    auth_client: TestClient,
) -> None:
    from uuid import UUID

    from app.database import get_db
    from app.main import app
    from app.models import PointAgent, PointOfSale, Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin_id = UUID(auth_client.get("/api/auth/me").json()["user"]["id"])
    admin = User(
        id=admin_id,
        full_name="Test Admin",
        phone="+221770000000",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
        auth_version=0,
    )
    point = PointOfSale(
        id=uuid4(),
        name="N'Djamena",
        city="N'Djamena",
        country_code="TD",
        active=True,
    )
    agent = User(
        id=uuid4(),
        full_name="Agent",
        phone="+235660000016",
        password_hash="not-used",
        role=Role(id=uuid4(), name="agent", permissions=[]),
        status="active",
        auth_version=0,
        address="Rue 1",
        country_code="TD",
        city="N'Djamena",
    )
    assignment = PointAgent(
        point_id=point.id,
        agent_id=agent.id,
        point=point,
        agent=agent,
        assigned_at=datetime.now(timezone.utc) - timedelta(minutes=5),
    )
    session = AdminAccountSession(admin, [admin, agent], assignment, open_session=uuid4())

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        response = auth_client.patch(
            f"/api/admin/users/{agent.id}",
            headers={"X-CSRF-Token": login.json()["csrf_token"]},
            json={
                "full_name": agent.full_name,
                "phone": agent.phone,
                "address": "Avenue Charles de Gaulle",
                "country_code": "SN",
                "city": "Dakar",
            },
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 409
    assert "clôturer sa caisse" in response.json()["detail"]
    assert agent.country_code == "TD"
    assert assignment.ended_at is None
    assert not session.committed


def test_admin_can_create_an_agent_account(auth_client: TestClient) -> None:
    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    response = auth_client.post(
        "/api/admin/users",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={
            "full_name": "Nouvel Agent",
            "phone": "+235660000000",
            "password": "Another-secure-password-456",
            "role": "agent",
            "address": "Avenue Charles de Gaulle",
            "country_code": "TD",
            "city": "N'Djamena",
        },
    )

    assert response.status_code == 201
    assert response.json()["role"] == "agent"
    assert response.json()["phone"] == "+235660000000"
    assert response.json()["address"] == "Avenue Charles de Gaulle"
    assert response.json()["country_code"] == "TD"
    assert response.json()["city"] == "N'Djamena"


def test_admin_cannot_create_an_agent_without_location(auth_client: TestClient) -> None:
    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    response = auth_client.post(
        "/api/admin/users",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={
            "full_name": "Agent sans adresse",
            "phone": "+235660000003",
            "password": "Another-secure-password-456",
            "role": "agent",
        },
    )

    assert response.status_code == 422


def test_admin_can_create_a_client_account(auth_client: TestClient) -> None:
    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    response = auth_client.post(
        "/api/admin/users",
        headers={"X-CSRF-Token": login.json()["csrf_token"]},
        json={
            "full_name": "Client de test",
            "phone": "+235660000002",
            "password": "Another-secure-password-456",
            "role": "client",
        },
    )

    assert response.status_code == 201
    assert response.json()["role"] == "client"
    assert response.json()["phone"] == "+235660000002"


def test_admin_can_list_clients_with_phone_numbers(auth_client: TestClient) -> None:
    from app.database import get_db
    from app.main import app
    from app.models import Role, User

    login = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "Secure-test-password-123"},
    )
    admin = User(
        id=uuid4(),
        full_name="Test Admin",
        phone="+221770000010",
        password_hash="not-used",
        role=Role(id=uuid4(), name="admin", permissions=[]),
        status="active",
    )
    client = User(
        id=uuid4(),
        full_name="Client de test",
        phone="+235660000010",
        password_hash="not-used",
        role=Role(id=uuid4(), name="client", permissions=[]),
        status="active",
    )
    session = ClientListSession(admin, [client])

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        response = auth_client.get("/api/admin/clients")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": str(client.id),
            "full_name": "Client de test",
            "phone": "+235660000010",
            "role": "client",
        }
    ]


def test_agent_cannot_list_client_phone_numbers(auth_client: TestClient) -> None:
    from app.database import get_db
    from app.main import app
    from app.models import Role, User
    from app.security import hash_password

    agent_role = Role(id=uuid4(), name="agent", permissions=[])
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+221770000011",
        password_hash=hash_password("Secure-test-password-123"),
        role=agent_role,
        status="active",
    )
    session = FakeSession(agent, {"agent": agent_role})

    async def override_session():
        yield session

    app.dependency_overrides[get_db] = override_session
    try:
        login = auth_client.post(
            "/api/auth/login",
            json={"phone": "+221770000011", "password": "Secure-test-password-123"},
        )
        response = auth_client.get("/api/admin/clients")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert login.status_code == 200
    assert response.status_code == 403


def test_agent_cannot_create_accounts(auth_client: TestClient) -> None:
    from app.database import get_db
    from app.main import app
    from app.models import Role, User
    from app.security import hash_password

    agent_role = Role(id=uuid4(), name="agent", permissions=[])
    agent = User(
        id=uuid4(),
        full_name="Test Agent",
        phone="+221770000001",
        password_hash=hash_password("Secure-test-password-123"),
        role=agent_role,
        status="active",
    )
    session = FakeSession(agent, {"agent": Role(id=uuid4(), name="agent", permissions=[])})

    async def override_agent_session():
        yield session

    app.dependency_overrides[get_db] = override_agent_session
    response = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000001", "password": "Secure-test-password-123"},
    )
    denied = auth_client.post(
        "/api/admin/users",
        headers={"X-CSRF-Token": response.json()["csrf_token"]},
        json={
            "full_name": "Un autre agent",
            "phone": "+235660000001",
            "password": "Another-secure-password-456",
            "role": "agent",
        },
    )
    app.dependency_overrides.pop(get_db, None)

    assert denied.status_code == 403
