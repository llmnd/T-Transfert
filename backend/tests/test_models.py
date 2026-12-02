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
