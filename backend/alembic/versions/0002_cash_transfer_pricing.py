"""Add configured exchange rates and operation idempotency.

Revision ID: 0002_cash_transfer_pricing
Revises: 0001_initial_schema
Create Date: 2026-12-02
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0002_cash_transfer_pricing"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "fee_rules",
        sa.Column("exchange_rate", sa.Numeric(precision=18, scale=8), nullable=True),
    )
    op.create_check_constraint(
        "ck_fee_rules_exchange_rate",
        "fee_rules",
        "exchange_rate IS NULL OR exchange_rate > 0",
    )

    op.add_column(
        "operations",
        sa.Column("exchange_rate", sa.Numeric(precision=18, scale=8), nullable=True),
    )
    op.add_column("operations", sa.Column("request_key", sa.Uuid(), nullable=True))
    op.create_check_constraint(
        "ck_operations_exchange_rate",
        "operations",
        "exchange_rate IS NULL OR exchange_rate > 0",
    )
    op.create_unique_constraint(
        "uq_operations_recorded_request_key",
        "operations",
        ["recorded_by", "request_key"],
    )


def downgrade() -> None:
    op.drop_constraint(
        "uq_operations_recorded_request_key",
        "operations",
        type_="unique",
    )
    op.drop_constraint("ck_operations_exchange_rate", "operations", type_="check")
    op.drop_column("operations", "request_key")
    op.drop_column("operations", "exchange_rate")
    op.drop_constraint("ck_fee_rules_exchange_rate", "fee_rules", type_="check")
    op.drop_column("fee_rules", "exchange_rate")
