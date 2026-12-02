from collections.abc import Iterator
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

    async def commit(self) -> None:
        return None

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


def test_short_login_password_uses_generic_error(auth_client: TestClient) -> None:
    response = auth_client.post(
        "/api/auth/login",
        json={"phone": "+221770000000", "password": "short"},
    )

    assert response.status_code == 401
    assert response.json() == {"detail": "Téléphone ou mot de passe incorrect."}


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
        },
    )

    assert response.status_code == 201
    assert response.json()["role"] == "agent"
    assert response.json()["phone"] == "+235660000000"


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
