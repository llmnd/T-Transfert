"""Store agent residential location for country-safe assignments."""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0010_agent_location"
down_revision: str | None = "0009_auth_version"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("address", sa.String(length=255), nullable=True))
    op.add_column("users", sa.Column("country_code", sa.CHAR(length=2), nullable=True))
    op.add_column("users", sa.Column("city", sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "city")
    op.drop_column("users", "country_code")
    op.drop_column("users", "address")
