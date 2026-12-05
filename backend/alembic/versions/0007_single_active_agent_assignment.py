"""Restrict each agent to one active point assignment.

Revision ID: 0007_single_active_agent_assignment
Revises: 0006_cash_alert_config
Create Date: 2026-12-03
"""

from typing import Sequence

from alembic import op
import sqlalchemy as sa

revision: str = "0007_single_active_agent_assignment"
down_revision: str | None = "0006_cash_alert_config"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                WITH ranked_assignments AS (
                    SELECT
                        point_id,
                        agent_id,
                        ROW_NUMBER() OVER (
                            PARTITION BY agent_id
                            ORDER BY assigned_at DESC, point_id DESC
                        ) AS assignment_rank
                    FROM point_agents
                    WHERE ended_at IS NULL
                )
                SELECT 1
                FROM ranked_assignments AS assignment
                JOIN cash_sessions AS cash_session
                  ON cash_session.point_id = assignment.point_id
                 AND cash_session.opened_by = assignment.agent_id
                 AND cash_session.closed_at IS NULL
                WHERE assignment.assignment_rank > 1
            ) THEN
                RAISE EXCEPTION
                    'Close active cash sessions at older agent assignments before applying migration 0007.';
            END IF;
        END
        $$;
        """
    )
    op.execute(
        """
        WITH ranked_assignments AS (
            SELECT
                point_id,
                agent_id,
                assigned_at,
                ROW_NUMBER() OVER (
                    PARTITION BY agent_id
                    ORDER BY assigned_at DESC, point_id DESC
                ) AS assignment_rank
            FROM point_agents
            WHERE ended_at IS NULL
        )
        UPDATE point_agents AS assignment
        SET ended_at = GREATEST(
            now(),
            assignment.assigned_at + interval '1 microsecond'
        )
        FROM ranked_assignments AS ranked
        WHERE assignment.point_id = ranked.point_id
          AND assignment.agent_id = ranked.agent_id
          AND assignment.assigned_at = ranked.assigned_at
          AND ranked.assignment_rank > 1
        """
    )
    op.create_index(
        "uq_point_agents_one_active_agent",
        "point_agents",
        ["agent_id"],
        unique=True,
        postgresql_where=sa.text("ended_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index(
        "uq_point_agents_one_active_agent",
        table_name="point_agents",
    )
