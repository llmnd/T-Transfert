import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv(
        "DATABASE_URL",
        "postgresql+asyncpg://postgres:postgres@localhost:5432/t_transfert",
    )
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key-for-authentication-only")
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


def test_get_openapi_specification(client: TestClient) -> None:
    response = client.get("/api/spec/api")

    assert response.status_code == 200
    assert "openapi:" in response.text


def test_get_diagram_source(client: TestClient) -> None:
    response = client.get("/api/diagrams/D01")

    assert response.status_code == 200
    assert "flowchart" in response.text
    assert response.headers["cache-control"] == "public, max-age=0, must-revalidate"


def test_health_check_reports_database_connection(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.routers import health

    async def connected() -> None:
        return None

    monkeypatch.setattr(health, "check_database_connection", connected)
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


def test_health_check_reports_database_failure(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.routers import health

    async def disconnected() -> None:
        raise SQLAlchemyError("connection failed")

    monkeypatch.setattr(health, "check_database_connection", disconnected)
    response = client.get("/health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}


@pytest.mark.parametrize(
    ("path", "message"),
    [
        ("/api/spec/unknown", "Spécification introuvable."),
        ("/api/diagrams/unknown", "Diagramme introuvable."),
    ],
)
def test_unknown_specification_or_diagram_returns_not_found(
    client: TestClient,
    path: str,
    message: str,
) -> None:
    response = client.get(path)

    assert response.status_code == 404
    assert response.json() == {"error": message}
