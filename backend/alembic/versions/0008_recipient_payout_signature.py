"""Store beneficiary signatures on cash payout receipts.

Revision ID: 0008_recipient_payout_signature
Revises: 0007_single_active_agent_assignment
Create Date: 2026-12-05
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0008_recipient_payout_signature"
down_revision: str | None = "0007_single_active_agent_assignment"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "receipts",
        sa.Column("recipient_signature_data_url", sa.Text(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("receipts", "recipient_signature_data_url")
