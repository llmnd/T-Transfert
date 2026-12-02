"""Record sender fee choice and manual Wave payout details.

Revision ID: 0003_manual_wave_payouts
Revises: 0002_cash_transfer_pricing
Create Date: 2026-12-02
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0003_manual_wave_payouts"
down_revision: str | None = "0002_cash_transfer_pricing"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "operations",
        sa.Column(
            "sender_pays_fee",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
    )
    op.add_column(
        "operations",
        sa.Column("payout_method", sa.String(length=20), nullable=True),
    )
    op.add_column(
        "operations",
        sa.Column("payout_reference", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "operations",
        sa.Column(
            "payout_fee_amount",
            sa.Numeric(precision=18, scale=2),
            server_default="0",
            nullable=False,
        ),
    )
    op.execute(
        "UPDATE operations SET payout_method = 'cash' WHERE status = 'paid'"
    )
    op.create_check_constraint(
        "ck_operations_payout_fee_amount",
        "operations",
        "payout_fee_amount >= 0",
    )
    op.create_check_constraint(
        "ck_operations_payout_method",
        "operations",
        "payout_method IS NULL OR payout_method IN ('cash', 'wave')",
    )
    op.create_check_constraint(
        "ck_operations_payout_reference",
        "operations",
        "(payout_method = 'wave' AND payout_reference IS NOT NULL "
        "AND length(trim(payout_reference)) > 0) "
        "OR (payout_method = 'cash' AND payout_reference IS NULL) "
        "OR payout_method IS NULL",
    )
    op.create_check_constraint(
        "ck_operations_payout_method_status",
        "operations",
        "(status = 'paid' AND payout_method IS NOT NULL) "
        "OR (status <> 'paid' AND payout_method IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_operations_payout_method_status",
        "operations",
        type_="check",
    )
    op.drop_constraint(
        "ck_operations_payout_reference",
        "operations",
        type_="check",
    )
    op.drop_constraint(
        "ck_operations_payout_method",
        "operations",
        type_="check",
    )
    op.drop_constraint(
        "ck_operations_payout_fee_amount",
        "operations",
        type_="check",
    )
    op.drop_column("operations", "payout_fee_amount")
    op.drop_column("operations", "payout_reference")
    op.drop_column("operations", "payout_method")
    op.drop_column("operations", "sender_pays_fee")
