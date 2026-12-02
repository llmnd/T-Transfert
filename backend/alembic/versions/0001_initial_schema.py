"""Create the initial T Transfert schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-02
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "roles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "name",
            sa.String(length=50),
            nullable=False,
        ),
        sa.Column(
            "permissions",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_roles"),
        sa.UniqueConstraint("name", name="uq_roles_name"),
    )
    op.create_table(
        "points_of_sale",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("city", sa.String(length=100), nullable=False),
        sa.Column("country_code", sa.CHAR(length=2), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint("country_code IN ('SN', 'TD')", name="ck_points_country_code"),
        sa.PrimaryKeyConstraint("id", name="pk_points_of_sale"),
    )
    op.create_index(
        "ix_points_country_active",
        "points_of_sale",
        ["country_code", "active"],
        unique=False,
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("full_name", sa.String(length=200), nullable=False),
        sa.Column("phone", sa.String(length=30), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["role_id"],
            ["roles.id"],
            name="fk_users_role_id_roles",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("phone", name="uq_users_phone"),
    )
    op.create_index(
        "ix_users_role_status",
        "users",
        ["role_id", "status"],
        unique=False,
    )
    op.create_table(
        "fee_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("source_country", sa.CHAR(length=2), nullable=False),
        sa.Column("destination_country", sa.CHAR(length=2), nullable=False),
        sa.Column("fee_rate", sa.Numeric(precision=5, scale=4), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint(
            "destination_country IN ('SN', 'TD')",
            name="ck_fee_rules_destination_country",
        ),
        sa.CheckConstraint(
            "fee_rate >= 0 AND fee_rate <= 1",
            name="ck_fee_rules_rate",
        ),
        sa.CheckConstraint(
            "source_country <> destination_country",
            name="ck_fee_rules_corridor",
        ),
        sa.CheckConstraint(
            "source_country IN ('SN', 'TD')",
            name="ck_fee_rules_source_country",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_fee_rules"),
        sa.UniqueConstraint(
            "source_country",
            "destination_country",
            name="uq_fee_rules_corridor",
        ),
    )
    op.create_table(
        "point_agents",
        sa.Column("point_id", sa.Uuid(), nullable=False),
        sa.Column("agent_id", sa.Uuid(), nullable=False),
        sa.Column(
            "assigned_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "ended_at IS NULL OR ended_at > assigned_at",
            name="ck_point_agents_end_after_assignment",
        ),
        sa.ForeignKeyConstraint(
            ["agent_id"],
            ["users.id"],
            name="fk_point_agents_agent_id_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["point_id"],
            ["points_of_sale.id"],
            name="fk_point_agents_point_id_points_of_sale",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("point_id", "agent_id", "assigned_at", name="pk_point_agents"),
    )
    op.create_index(
        "ix_point_agents_agent_ended",
        "point_agents",
        ["agent_id", "ended_at"],
        unique=False,
    )
    op.create_index(
        "ix_point_agents_point_ended",
        "point_agents",
        ["point_id", "ended_at"],
        unique=False,
    )
    op.create_table(
        "operations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("receipt_number", sa.String(length=50), nullable=False),
        sa.Column("sender_name", sa.String(length=200), nullable=False),
        sa.Column("sender_phone", sa.String(length=30), nullable=True),
        sa.Column("recipient_name", sa.String(length=200), nullable=False),
        sa.Column("recipient_phone", sa.String(length=30), nullable=True),
        sa.Column("source_country", sa.CHAR(length=2), nullable=False),
        sa.Column("destination_country", sa.CHAR(length=2), nullable=False),
        sa.Column("source_currency", sa.CHAR(length=3), nullable=False),
        sa.Column("destination_currency", sa.CHAR(length=3), nullable=False),
        sa.Column("amount_sent", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("fee_rate", sa.Numeric(precision=5, scale=4), nullable=False),
        sa.Column("fee_amount", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("amount_to_receive", sa.Numeric(precision=18, scale=2), nullable=False),
        sa.Column("source_point_id", sa.Uuid(), nullable=False),
        sa.Column("destination_point_id", sa.Uuid(), nullable=False),
        sa.Column("recorded_by", sa.Uuid(), nullable=False),
        sa.Column("paid_by", sa.Uuid(), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'awaiting_payout'"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancellation_reason", sa.Text(), nullable=True),
        sa.Column("cancelled_by", sa.Uuid(), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "amount_sent > 0",
            name="ck_operations_amount_sent_positive",
        ),
        sa.CheckConstraint(
            "amount_to_receive > 0",
            name="ck_operations_receive_amount_positive",
        ),
        sa.CheckConstraint(
            "fee_amount >= 0",
            name="ck_operations_fee_amount",
        ),
        sa.CheckConstraint(
            "fee_rate >= 0 AND fee_rate <= 1",
            name="ck_operations_fee_rate",
        ),
        sa.CheckConstraint(
            "(status = 'cancelled' AND cancelled_by IS NOT NULL "
            "AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL) "
            "OR (status <> 'cancelled' AND cancelled_by IS NULL "
            "AND cancelled_at IS NULL AND cancellation_reason IS NULL)",
            name="ck_operations_cancellation_consistency",
        ),
        sa.CheckConstraint(
            "source_country IN ('SN', 'TD') AND destination_country IN ('SN', 'TD')",
            name="ck_operations_countries",
        ),
        sa.CheckConstraint(
            "source_country <> destination_country",
            name="ck_operations_corridor",
        ),
        sa.CheckConstraint(
            "source_currency IN ('XOF', 'XAF') AND destination_currency IN ('XOF', 'XAF')",
            name="ck_operations_currencies",
        ),
        sa.CheckConstraint(
            "(status = 'paid' AND paid_by IS NOT NULL AND paid_at IS NOT NULL) "
            "OR (status <> 'paid' AND paid_by IS NULL AND paid_at IS NULL)",
            name="ck_operations_payout_consistency",
        ),
        sa.CheckConstraint(
            "status IN ('awaiting_payout', 'paid', 'cancelled')",
            name="ck_operations_status",
        ),
        sa.ForeignKeyConstraint(
            ["cancelled_by"],
            ["users.id"],
            name="fk_operations_cancelled_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["destination_point_id"],
            ["points_of_sale.id"],
            name="fk_operations_destination_point_id_points_of_sale",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["paid_by"],
            ["users.id"],
            name="fk_operations_paid_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["recorded_by"],
            ["users.id"],
            name="fk_operations_recorded_by_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_point_id"],
            ["points_of_sale.id"],
            name="fk_operations_source_point_id_points_of_sale",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_operations"),
        sa.UniqueConstraint("receipt_number", name="uq_operations_receipt_number"),
    )
    op.create_index(
        "ix_operations_destination_created",
        "operations",
        ["destination_point_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_operations_source_created",
        "operations",
        ["source_point_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_operations_status_created",
        "operations",
        ["status", "created_at"],
        unique=False,
    )
    op.create_table(
        "operation_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("operation_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("event_type", sa.String(length=50), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
            name="fk_operation_events_actor_id_users",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["operation_id"],
            ["operations.id"],
            name="fk_operation_events_operation_id_operations",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_operation_events"),
    )
    op.create_index(
        "ix_operation_events_actor_created",
        "operation_events",
        ["actor_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_operation_events_operation_created",
        "operation_events",
        ["operation_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "receipts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("operation_id", sa.Uuid(), nullable=False),
        sa.Column("receipt_number", sa.String(length=50), nullable=False),
        sa.Column("qr_reference", sa.String(length=100), nullable=False),
        sa.Column(
            "issued_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["operation_id"],
            ["operations.id"],
            name="fk_receipts_operation_id_operations",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_receipts"),
        sa.UniqueConstraint("operation_id", name="uq_receipts_operation"),
        sa.UniqueConstraint("qr_reference", name="uq_receipts_qr_reference"),
        sa.UniqueConstraint("receipt_number", name="uq_receipts_receipt_number"),
    )

    op.execute(
        sa.text(
            """
            INSERT INTO roles (id, name, permissions) VALUES
            ('1a02a8c0-9cdb-4c97-9ee5-2a6f5c097903', 'agent',
             '["record_deposit", "confirm_payout", "view_point_operations"]'::jsonb),
            ('238218a2-a31d-49d5-90b0-d14fac6e76fc', 'admin',
             '["view_all_operations", "manage_agents", "manage_points_of_sale",
              "cancel_pending_operation", "view_financial_dashboard"]'::jsonb),
            ('4a53eaef-13ab-413c-977a-f1e56b6bc58c', 'client',
             '["view_own_account", "show_own_qr"]'::jsonb)
            """
        )
    )


def downgrade() -> None:
    op.drop_table("receipts")
    op.drop_index("ix_operation_events_operation_created", table_name="operation_events")
    op.drop_index("ix_operation_events_actor_created", table_name="operation_events")
    op.drop_table("operation_events")
    op.drop_index("ix_operations_status_created", table_name="operations")
    op.drop_index("ix_operations_source_created", table_name="operations")
    op.drop_index("ix_operations_destination_created", table_name="operations")
    op.drop_table("operations")
    op.drop_index("ix_point_agents_point_ended", table_name="point_agents")
    op.drop_index("ix_point_agents_agent_ended", table_name="point_agents")
    op.drop_table("point_agents")
    op.drop_table("fee_rules")
    op.drop_index("ix_users_role_status", table_name="users")
    op.drop_table("users")
    op.drop_index("ix_points_country_active", table_name="points_of_sale")
    op.drop_table("points_of_sale")
    op.drop_table("roles")
