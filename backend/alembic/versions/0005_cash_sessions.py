"""Add per-agent cash sessions and link cash operations to them.

Revision ID: 0005_cash_sessions
Revises: 0004_cash_controls_and_audit
Create Date: 2026-12-02
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0005_cash_sessions"
down_revision: str | None = "0004_cash_controls_and_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cash_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("point_id", sa.Uuid(), nullable=False),
        sa.Column("currency", sa.CHAR(length=3), nullable=False),
        sa.Column("opened_by", sa.Uuid(), nullable=False),
        sa.Column(
            "opened_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("opening_balance", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("opening_expected_balance", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column(
            "opening_variance",
            sa.Numeric(precision=18, scale=2),
            server_default="0",
            nullable=False,
        ),
        sa.Column("closed_by", sa.Uuid(), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("adjustment_total", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column("theoretical_balance", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column("counted_balance", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.Column("variance", sa.Numeric(precision=18, scale=2), nullable=True),
        sa.CheckConstraint("currency IN ('XOF', 'XAF')", name="ck_cash_sessions_currency"),
        sa.CheckConstraint("opening_balance >= 0", name="ck_cash_sessions_opening_nonnegative"),
        sa.CheckConstraint(
            "opening_expected_balance IS NULL OR opening_expected_balance >= 0",
            name="ck_cash_sessions_expected_opening_nonnegative",
        ),
        sa.CheckConstraint(
            "(opening_expected_balance IS NULL AND opening_variance = 0) OR "
            "(opening_expected_balance IS NOT NULL AND "
            "opening_variance = opening_balance - opening_expected_balance)",
            name="ck_cash_sessions_opening_variance_consistency",
        ),
        sa.CheckConstraint(
            "(closed_at IS NULL AND closed_by IS NULL AND theoretical_balance IS NULL "
            "AND counted_balance IS NULL AND variance IS NULL) OR "
            "(closed_at IS NOT NULL AND closed_by IS NOT NULL "
            "AND theoretical_balance IS NOT NULL AND counted_balance IS NOT NULL "
            "AND variance IS NOT NULL AND closed_by = opened_by)",
            name="ck_cash_sessions_close_consistency",
        ),
        sa.ForeignKeyConstraint(
            ["point_id"],
            ["points_of_sale.id"],
            name="fk_cash_sessions_point_id_points_of_sale",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["opened_by"],
            ["users.id"],
            name="fk_cash_sessions_opened_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["closed_by"],
            ["users.id"],
            name="fk_cash_sessions_closed_by_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_cash_sessions"),
    )
    op.create_index(
        "uq_cash_sessions_one_open_per_point",
        "cash_sessions",
        ["point_id"],
        unique=True,
        postgresql_where=sa.text("closed_at IS NULL"),
    )
    op.create_index(
        "ix_cash_sessions_point_opened",
        "cash_sessions",
        ["point_id", sa.text("opened_at DESC")],
    )
    op.create_index(
        "ix_cash_sessions_closed_at",
        "cash_sessions",
        [sa.text("closed_at DESC")],
    )
    op.create_table(
        "cash_session_adjustments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("cash_session_id", sa.Uuid(), nullable=False),
        sa.Column("direction", sa.String(length=3), nullable=False),
        sa.Column("amount", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("recorded_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "direction IN ('in', 'out')",
            name="ck_cash_session_adjustments_direction",
        ),
        sa.CheckConstraint(
            "amount > 0",
            name="ck_cash_session_adjustments_amount_positive",
        ),
        sa.ForeignKeyConstraint(
            ["cash_session_id"],
            ["cash_sessions.id"],
            name="fk_cash_session_adjustments_cash_session_id_cash_sessions",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"],
            ["users.id"],
            name="fk_cash_session_adjustments_recorded_by_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_cash_session_adjustments"),
    )
    op.create_index(
        "ix_cash_session_adjustments_session_created",
        "cash_session_adjustments",
        ["cash_session_id", "created_at"],
    )

    for column in ("deposit_cash_session_id", "payout_cash_session_id", "refund_cash_session_id"):
        op.add_column(
            "operations",
            sa.Column(column, sa.Uuid(), nullable=True),
        )
        op.create_foreign_key(
            f"fk_operations_{column}_cash_sessions",
            "operations",
            "cash_sessions",
            [column],
            ["id"],
            ondelete="RESTRICT",
        )
    op.create_index(
        "ix_operations_deposit_cash_session",
        "operations",
        ["deposit_cash_session_id"],
    )
    op.create_index(
        "ix_operations_payout_cash_session",
        "operations",
        ["payout_cash_session_id"],
    )
    op.create_index(
        "ix_operations_refund_cash_session",
        "operations",
        ["refund_cash_session_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_operations_refund_cash_session", table_name="operations")
    op.drop_index("ix_operations_payout_cash_session", table_name="operations")
    op.drop_index("ix_operations_deposit_cash_session", table_name="operations")
    for column in ("refund_cash_session_id", "payout_cash_session_id", "deposit_cash_session_id"):
        op.drop_constraint(
            f"fk_operations_{column}_cash_sessions",
            "operations",
            type_="foreignkey",
        )
        op.drop_column("operations", column)
    op.drop_index(
        "ix_cash_session_adjustments_session_created",
        table_name="cash_session_adjustments",
    )
    op.drop_table("cash_session_adjustments")
    op.drop_index("ix_cash_sessions_closed_at", table_name="cash_sessions")
    op.drop_index("ix_cash_sessions_point_opened", table_name="cash_sessions")
    op.drop_index("uq_cash_sessions_one_open_per_point", table_name="cash_sessions")
    op.drop_table("cash_sessions")
