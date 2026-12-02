"""Add persistent cash alert configuration.

Revision ID: 0006_cash_alert_config
Revises: 0005_cash_sessions
Create Date: 2026-12-02
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0006_cash_alert_config"
down_revision: str | None = "0005_cash_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cash_alert_config",
        sa.Column("id", sa.SmallInteger(), nullable=False),
        sa.Column(
            "variance_threshold_xof",
            sa.Numeric(precision=18, scale=2),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "variance_threshold_xaf",
            sa.Numeric(precision=18, scale=2),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "open_session_hours",
            sa.SmallInteger(),
            server_default="12",
            nullable=False,
        ),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("id = 1", name="ck_cash_alert_config_singleton"),
        sa.CheckConstraint(
            "variance_threshold_xof >= 0 AND variance_threshold_xaf >= 0",
            name="ck_cash_alert_config_nonnegative_thresholds",
        ),
        sa.CheckConstraint(
            "open_session_hours >= 0",
            name="ck_cash_alert_config_nonnegative_hours",
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
            name="fk_cash_alert_config_updated_by_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_cash_alert_config"),
    )


def downgrade() -> None:
    op.drop_table("cash_alert_config")
