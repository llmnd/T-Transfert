from sqlalchemy.orm import configure_mappers

from app.models import Base


def test_documented_business_tables_and_relationships_are_mapped() -> None:
    configure_mappers()

    assert set(Base.metadata.tables) == {
        "roles",
        "users",
        "points_of_sale",
        "point_agents",
        "fee_rules",
        "operations",
        "receipts",
        "operation_events",
        "cash_closings",
        "cash_closing_adjustments",
        "audit_events",
        "cash_sessions",
        "cash_session_adjustments",
        "cash_alert_config",
    }


def test_operation_schema_enforces_valid_states_and_terminal_metadata() -> None:
    constraints = {
        constraint.name: str(constraint.sqltext)
        for constraint in Base.metadata.tables["operations"].constraints
        if constraint.name and hasattr(constraint, "sqltext")
    }

    assert "ck_operations_status" in constraints
    assert "ck_operations_payout_consistency" in constraints
    assert "ck_operations_cancellation_consistency" in constraints
    assert "ck_operations_refund_amount_consistency" in constraints
    assert "ck_operations_refund_confirmation_consistency" in constraints


def test_cash_sessions_enforce_one_open_session_per_point() -> None:
    session_table = Base.metadata.tables["cash_sessions"]
    indexes = {index.name: index for index in session_table.indexes}

    active_session_index = indexes["uq_cash_sessions_one_open_per_point"]
    assert active_session_index.unique
    assert str(active_session_index.dialect_options["postgresql"]["where"]) == "closed_at IS NULL"
