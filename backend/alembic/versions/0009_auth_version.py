"""Revoke existing sessions after password changes."""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0009_auth_version"
down_revision: str | None = "0008_recipient_signature"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("auth_version", sa.Integer(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("users", "auth_version")
