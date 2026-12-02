"""Add daily cash closings and business audit events.

Revision ID: 0004_cash_controls_and_audit
Revises: 0003_manual_wave_payouts
Create Date: 2026-12-02
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0004_cash_controls_and_audit"
down_revision: str | None = "0003_manual_wave_payouts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_operations_status", "operations", type_="check")
    op.drop_constraint("ck_operations_cancellation_consistency", "operations", type_="check")
    op.alter_column(
        "operations",
        "status",
        existing_type=sa.String(length=20),
        type_=sa.String(length=30),
        existing_nullable=False,
    )
    op.add_column(
        "operations",
        sa.Column("refund_amount", sa.Numeric(precision=18, scale=2), nullable=True),
    )
    op.add_column(
        "operations",
        sa.Column("refunded_by", sa.Uuid(), nullable=True),
    )
    op.add_column(
        "operations",
        sa.Column("refunded_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_operations_refunded_by_users",
        "operations",
        "users",
        ["refunded_by"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_operations_status",
        "operations",
        "status IN ('awaiting_payout', 'paid', 'cancelled', "
        "'cancelled_pending_refund', 'cancelled_refunded')",
    )
    op.create_check_constraint(
        "ck_operations_cancellation_consistency",
        "operations",
        "(status IN ('cancelled', 'cancelled_pending_refund', 'cancelled_refunded') "
        "AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL "
        "AND cancellation_reason IS NOT NULL) "
        "OR (status NOT IN ('cancelled', 'cancelled_pending_refund', 'cancelled_refunded') "
        "AND cancelled_by IS NULL AND cancelled_at IS NULL "
        "AND cancellation_reason IS NULL)",
    )
    op.create_check_constraint(
        "ck_operations_refund_amount_consistency",
        "operations",
        "(status IN ('cancelled_pending_refund', 'cancelled_refunded') "
        "AND refund_amount IS NOT NULL AND refund_amount > 0) "
        "OR (status IN ('awaiting_payout', 'paid', 'cancelled') "
        "AND refund_amount IS NULL)",
    )
    op.create_check_constraint(
        "ck_operations_refund_confirmation_consistency",
        "operations",
        "(status = 'cancelled_refunded' AND refunded_by IS NOT NULL "
        "AND refunded_at IS NOT NULL) "
        "OR (status <> 'cancelled_refunded' AND refunded_by IS NULL "
        "AND refunded_at IS NULL)",
    )

    op.create_table(
        "audit_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(length=100), nullable=False),
        sa.Column("entity_type", sa.String(length=50), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=True),
        sa.Column(
            "details",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
            name="fk_audit_events_actor_id_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_audit_events"),
    )
    op.create_index(
        "ix_audit_events_created",
        "audit_events",
        [sa.text("created_at DESC")],
    )
    op.create_index(
        "ix_audit_events_actor_created",
        "audit_events",
        ["actor_id", sa.text("created_at DESC")],
    )
    op.create_index(
        "ix_audit_events_entity",
        "audit_events",
        ["entity_type", "entity_id"],
    )

    op.create_table(
        "cash_closings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("point_id", sa.Uuid(), nullable=False),
        sa.Column("business_date", sa.Date(), nullable=False),
        sa.Column("currency", sa.CHAR(length=3), nullable=False),
        sa.Column("opening_balance", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("cash_deposits", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("cash_payouts", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("adjustment_total", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("theoretical_balance", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("counted_balance", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("variance", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("closed_by", sa.Uuid(), nullable=False),
        sa.Column(
            "closed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("currency IN ('XOF', 'XAF')", name="ck_cash_closings_currency"),
        sa.CheckConstraint("opening_balance >= 0", name="ck_cash_closings_opening_nonnegative"),
        sa.CheckConstraint("cash_deposits >= 0", name="ck_cash_closings_deposits_nonnegative"),
        sa.CheckConstraint("cash_payouts >= 0", name="ck_cash_closings_payouts_nonnegative"),
        sa.CheckConstraint("counted_balance >= 0", name="ck_cash_closings_counted_nonnegative"),
        sa.ForeignKeyConstraint(
            ["point_id"],
            ["points_of_sale.id"],
            name="fk_cash_closings_point_id_points_of_sale",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["closed_by"],
            ["users.id"],
            name="fk_cash_closings_closed_by_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_cash_closings"),
        sa.UniqueConstraint(
            "point_id",
            "business_date",
            "currency",
            name="uq_cash_closings_point_day_currency",
        ),
    )
    op.create_index(
        "ix_cash_closings_point_date",
        "cash_closings",
        ["point_id", sa.text("business_date DESC")],
    )

    op.create_table(
        "cash_closing_adjustments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("closing_id", sa.Uuid(), nullable=False),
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
            name="ck_cash_adjustments_direction",
        ),
        sa.CheckConstraint(
            "amount > 0",
            name="ck_cash_adjustments_amount_positive",
        ),
        sa.ForeignKeyConstraint(
            ["closing_id"],
            ["cash_closings.id"],
            name="fk_cash_closing_adjustments_closing_id_cash_closings",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"],
            ["users.id"],
            name="fk_cash_closing_adjustments_recorded_by_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_cash_closing_adjustments"),
    )
    op.create_index(
        "ix_cash_closing_adjustments_closing",
        "cash_closing_adjustments",
        ["closing_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_operations_refund_confirmation_consistency",
        "operations",
        type_="check",
    )
    op.drop_constraint(
        "ck_operations_refund_amount_consistency",
        "operations",
        type_="check",
    )
    op.drop_constraint(
        "ck_operations_cancellation_consistency",
        "operations",
        type_="check",
    )
    op.drop_constraint("ck_operations_status", "operations", type_="check")
    op.execute(
        "UPDATE operations SET status = 'cancelled' "
        "WHERE status IN ('cancelled_pending_refund', 'cancelled_refunded')"
    )
    op.drop_constraint("fk_operations_refunded_by_users", "operations", type_="foreignkey")
    op.drop_column("operations", "refunded_at")
    op.drop_column("operations", "refunded_by")
    op.drop_column("operations", "refund_amount")
    op.alter_column(
        "operations",
        "status",
        existing_type=sa.String(length=30),
        type_=sa.String(length=20),
        existing_nullable=False,
    )
    op.create_check_constraint(
        "ck_operations_status",
        "operations",
        "status IN ('awaiting_payout', 'paid', 'cancelled')",
    )
    op.create_check_constraint(
        "ck_operations_cancellation_consistency",
        "operations",
        "(status = 'cancelled' AND cancelled_by IS NOT NULL "
        "AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL) "
        "OR (status <> 'cancelled' AND cancelled_by IS NULL "
        "AND cancelled_at IS NULL AND cancellation_reason IS NULL)",
    )
    op.drop_index(
        "ix_cash_closing_adjustments_closing",
        table_name="cash_closing_adjustments",
    )
    op.drop_table("cash_closing_adjustments")
    op.drop_index("ix_cash_closings_point_date", table_name="cash_closings")
    op.drop_table("cash_closings")
    op.drop_index("ix_audit_events_entity", table_name="audit_events")
    op.drop_index("ix_audit_events_actor_created", table_name="audit_events")
    op.drop_index("ix_audit_events_created", table_name="audit_events")
    op.drop_table("audit_events")
