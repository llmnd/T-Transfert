from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    permissions: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default=text("'[]'::jsonb"),
    )
    users: Mapped[list[User]] = relationship(back_populates="role")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index("ix_users_role_status", "role_id", "status"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    phone: Mapped[str] = mapped_column(String(30), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    address: Mapped[str | None] = mapped_column(String(255))
    country_code: Mapped[str | None] = mapped_column(CHAR(2))
    city: Mapped[str | None] = mapped_column(String(100))
    auth_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )
    role_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("roles.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    role: Mapped[Role] = relationship(back_populates="users")
    assignments: Mapped[list[PointAgent]] = relationship(back_populates="agent")
    recorded_operations: Mapped[list[Operation]] = relationship(
        back_populates="recorder",
        foreign_keys="Operation.recorded_by",
    )
    paid_operations: Mapped[list[Operation]] = relationship(
        back_populates="payout_agent",
        foreign_keys="Operation.paid_by",
    )
    operation_events: Mapped[list[OperationEvent]] = relationship(back_populates="actor")


class PointOfSale(Base):
    __tablename__ = "points_of_sale"
    __table_args__ = (
        CheckConstraint("country_code IN ('SN', 'TD')", name="ck_points_country_code"),
        Index("ix_points_country_active", "country_code", "active"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    country_code: Mapped[str] = mapped_column(CHAR(2), nullable=False)
    active: Mapped[bool] = mapped_column(nullable=False, default=True, server_default="true")

    assignments: Mapped[list[PointAgent]] = relationship(back_populates="point")
    source_operations: Mapped[list[Operation]] = relationship(
        back_populates="source_point",
        foreign_keys="Operation.source_point_id",
    )
    destination_operations: Mapped[list[Operation]] = relationship(
        back_populates="destination_point",
        foreign_keys="Operation.destination_point_id",
    )


class PointAgent(Base):
    __tablename__ = "point_agents"
    __table_args__ = (
        CheckConstraint(
            "ended_at IS NULL OR ended_at > assigned_at",
            name="ck_point_agents_end_after_assignment",
        ),
        Index("ix_point_agents_point_ended", "point_id", "ended_at"),
        Index("ix_point_agents_agent_ended", "agent_id", "ended_at"),
        Index(
            "uq_point_agents_one_active_agent",
            "agent_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
        ),
    )

    point_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("points_of_sale.id", ondelete="RESTRICT"),
        primary_key=True,
    )
    agent_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        primary_key=True,
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        primary_key=True,
        server_default=func.now(),
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    point: Mapped[PointOfSale] = relationship(back_populates="assignments")
    agent: Mapped[User] = relationship(back_populates="assignments")


class FeeRule(Base):
    __tablename__ = "fee_rules"
    __table_args__ = (
        CheckConstraint(
            "source_country IN ('SN', 'TD')",
            name="ck_fee_rules_source_country",
        ),
        CheckConstraint(
            "destination_country IN ('SN', 'TD')",
            name="ck_fee_rules_destination_country",
        ),
        CheckConstraint("source_country <> destination_country", name="ck_fee_rules_corridor"),
        CheckConstraint("fee_rate >= 0 AND fee_rate <= 1", name="ck_fee_rules_rate"),
        CheckConstraint(
            "exchange_rate IS NULL OR exchange_rate > 0",
            name="ck_fee_rules_exchange_rate",
        ),
        UniqueConstraint(
            "source_country",
            "destination_country",
            name="uq_fee_rules_corridor",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    source_country: Mapped[str] = mapped_column(CHAR(2), nullable=False)
    destination_country: Mapped[str] = mapped_column(CHAR(2), nullable=False)
    fee_rate: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    exchange_rate: Mapped[Decimal | None] = mapped_column(Numeric(18, 8))
    active: Mapped[bool] = mapped_column(nullable=False, default=True, server_default="true")


class Operation(Base):
    __tablename__ = "operations"
    __table_args__ = (
        CheckConstraint(
            "status IN ('awaiting_payout', 'paid', 'cancelled', "
            "'cancelled_pending_refund', 'cancelled_refunded')",
            name="ck_operations_status",
        ),
        CheckConstraint("amount_sent > 0", name="ck_operations_amount_sent_positive"),
        CheckConstraint("fee_rate >= 0 AND fee_rate <= 1", name="ck_operations_fee_rate"),
        CheckConstraint("fee_amount >= 0", name="ck_operations_fee_amount"),
        CheckConstraint("payout_fee_amount >= 0", name="ck_operations_payout_fee_amount"),
        CheckConstraint(
            "payout_method IS NULL OR payout_method IN ('cash', 'wave')",
            name="ck_operations_payout_method",
        ),
        CheckConstraint(
            "(payout_method = 'wave' AND payout_reference IS NOT NULL "
            "AND length(trim(payout_reference)) > 0) "
            "OR (payout_method = 'cash' AND payout_reference IS NULL) "
            "OR payout_method IS NULL",
            name="ck_operations_payout_reference",
        ),
        CheckConstraint(
            "(status = 'paid' AND payout_method IS NOT NULL) "
            "OR (status <> 'paid' AND payout_method IS NULL)",
            name="ck_operations_payout_method_status",
        ),
        CheckConstraint(
            "exchange_rate IS NULL OR exchange_rate > 0",
            name="ck_operations_exchange_rate",
        ),
        CheckConstraint("amount_to_receive > 0", name="ck_operations_receive_amount_positive"),
        CheckConstraint(
            "source_country IN ('SN', 'TD') AND destination_country IN ('SN', 'TD')",
            name="ck_operations_countries",
        ),
        CheckConstraint(
            "source_currency IN ('XOF', 'XAF') AND destination_currency IN ('XOF', 'XAF')",
            name="ck_operations_currencies",
        ),
        CheckConstraint("source_country <> destination_country", name="ck_operations_corridor"),
        CheckConstraint(
            "(status = 'paid' AND paid_by IS NOT NULL AND paid_at IS NOT NULL) "
            "OR (status <> 'paid' AND paid_by IS NULL AND paid_at IS NULL)",
            name="ck_operations_payout_consistency",
        ),
        CheckConstraint(
            "(status IN ('cancelled', 'cancelled_pending_refund', 'cancelled_refunded') "
            "AND cancelled_by IS NOT NULL "
            "AND cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL) "
            "OR (status NOT IN ('cancelled', 'cancelled_pending_refund', 'cancelled_refunded') "
            "AND cancelled_by IS NULL "
            "AND cancelled_at IS NULL AND cancellation_reason IS NULL)",
            name="ck_operations_cancellation_consistency",
        ),
        CheckConstraint(
            "(status IN ('cancelled_pending_refund', 'cancelled_refunded') "
            "AND refund_amount IS NOT NULL AND refund_amount > 0) "
            "OR (status IN ('awaiting_payout', 'paid', 'cancelled') "
            "AND refund_amount IS NULL)",
            name="ck_operations_refund_amount_consistency",
        ),
        CheckConstraint(
            "(status = 'cancelled_refunded' AND refunded_by IS NOT NULL "
            "AND refunded_at IS NOT NULL) "
            "OR (status <> 'cancelled_refunded' AND refunded_by IS NULL "
            "AND refunded_at IS NULL)",
            name="ck_operations_refund_confirmation_consistency",
        ),
        Index("ix_operations_status_created", "status", "created_at"),
        Index("ix_operations_source_created", "source_point_id", text("created_at DESC")),
        Index("ix_operations_destination_created", "destination_point_id", text("created_at DESC")),
        UniqueConstraint(
            "recorded_by",
            "request_key",
            name="uq_operations_recorded_request_key",
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    receipt_number: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    sender_name: Mapped[str] = mapped_column(String(200), nullable=False)
    sender_phone: Mapped[str | None] = mapped_column(String(30))
    recipient_name: Mapped[str] = mapped_column(String(200), nullable=False)
    recipient_phone: Mapped[str | None] = mapped_column(String(30))
    source_country: Mapped[str] = mapped_column(CHAR(2), nullable=False)
    destination_country: Mapped[str] = mapped_column(CHAR(2), nullable=False)
    source_currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    destination_currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    amount_sent: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    fee_rate: Mapped[Decimal] = mapped_column(Numeric(5, 4), nullable=False)
    exchange_rate: Mapped[Decimal | None] = mapped_column(Numeric(18, 8))
    fee_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    amount_to_receive: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    sender_pays_fee: Mapped[bool] = mapped_column(
        nullable=False,
        default=False,
        server_default="false",
    )
    payout_method: Mapped[str | None] = mapped_column(String(20))
    payout_reference: Mapped[str | None] = mapped_column(String(100))
    payout_fee_amount: Mapped[Decimal] = mapped_column(
        Numeric(18, 2),
        nullable=False,
        default=Decimal("0"),
        server_default="0",
    )
    source_point_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("points_of_sale.id", ondelete="RESTRICT"),
        nullable=False,
    )
    destination_point_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("points_of_sale.id", ondelete="RESTRICT"),
        nullable=False,
    )
    recorded_by: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    deposit_cash_session_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("cash_sessions.id", ondelete="RESTRICT"),
    )
    payout_cash_session_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("cash_sessions.id", ondelete="RESTRICT"),
    )
    refund_cash_session_id: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("cash_sessions.id", ondelete="RESTRICT"),
    )
    request_key: Mapped[UUID | None] = mapped_column(Uuid)
    paid_by: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
    )
    status: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
        default="awaiting_payout",
        server_default="awaiting_payout",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancellation_reason: Mapped[str | None] = mapped_column(Text)
    cancelled_by: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    refund_amount: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    refunded_by: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
    )
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    source_point: Mapped[PointOfSale] = relationship(
        back_populates="source_operations",
        foreign_keys=[source_point_id],
    )
    destination_point: Mapped[PointOfSale] = relationship(
        back_populates="destination_operations",
        foreign_keys=[destination_point_id],
    )
    recorder: Mapped[User] = relationship(
        back_populates="recorded_operations",
        foreign_keys=[recorded_by],
    )
    payout_agent: Mapped[User | None] = relationship(
        back_populates="paid_operations",
        foreign_keys=[paid_by],
    )
    cancellation_agent: Mapped[User | None] = relationship(foreign_keys=[cancelled_by])
    refund_agent: Mapped[User | None] = relationship(foreign_keys=[refunded_by])
    receipt: Mapped[Receipt | None] = relationship(
        back_populates="operation",
        uselist=False,
    )
    events: Mapped[list[OperationEvent]] = relationship(back_populates="operation")


class Receipt(Base):
    __tablename__ = "receipts"
    __table_args__ = (UniqueConstraint("operation_id", name="uq_receipts_operation"),)

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    operation_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("operations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    receipt_number: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    qr_reference: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    recipient_signature_data_url: Mapped[str | None] = mapped_column(Text)
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    operation: Mapped[Operation] = relationship(back_populates="receipt")


class OperationEvent(Base):
    __tablename__ = "operation_events"
    __table_args__ = (
        Index("ix_operation_events_operation_created", "operation_id", "created_at"),
        Index("ix_operation_events_actor_created", "actor_id", text("created_at DESC")),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    operation_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("operations.id", ondelete="RESTRICT"),
        nullable=False,
    )
    actor_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)
    reason: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    operation: Mapped[Operation] = relationship(back_populates="events")
    actor: Mapped[User] = relationship(back_populates="operation_events")


class CashClosing(Base):
    __tablename__ = "cash_closings"
    __table_args__ = (
        CheckConstraint("currency IN ('XOF', 'XAF')", name="ck_cash_closings_currency"),
        CheckConstraint("opening_balance >= 0", name="ck_cash_closings_opening_nonnegative"),
        CheckConstraint("cash_deposits >= 0", name="ck_cash_closings_deposits_nonnegative"),
        CheckConstraint("cash_payouts >= 0", name="ck_cash_closings_payouts_nonnegative"),
        CheckConstraint("counted_balance >= 0", name="ck_cash_closings_counted_nonnegative"),
        UniqueConstraint(
            "point_id",
            "business_date",
            "currency",
            name="uq_cash_closings_point_day_currency",
        ),
        Index("ix_cash_closings_point_date", "point_id", text("business_date DESC")),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    point_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("points_of_sale.id", ondelete="RESTRICT"),
        nullable=False,
    )
    business_date: Mapped[date] = mapped_column(Date, nullable=False)
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    opening_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    cash_deposits: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    cash_payouts: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    adjustment_total: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    theoretical_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    counted_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    variance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    closed_by: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    closed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    point: Mapped[PointOfSale] = relationship()
    agent: Mapped[User] = relationship()
    adjustments: Mapped[list[CashClosingAdjustment]] = relationship(
        back_populates="closing",
        cascade="all, delete-orphan",
        order_by="CashClosingAdjustment.created_at",
    )


class CashClosingAdjustment(Base):
    __tablename__ = "cash_closing_adjustments"
    __table_args__ = (
        CheckConstraint("direction IN ('in', 'out')", name="ck_cash_adjustments_direction"),
        CheckConstraint("amount > 0", name="ck_cash_adjustments_amount_positive"),
        Index("ix_cash_closing_adjustments_closing", "closing_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    closing_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("cash_closings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    direction: Mapped[str] = mapped_column(String(3), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_by: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    closing: Mapped[CashClosing] = relationship(back_populates="adjustments")
    agent: Mapped[User] = relationship()


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (
        Index("ix_audit_events_created", text("created_at DESC")),
        Index("ix_audit_events_actor_created", "actor_id", text("created_at DESC")),
        Index("ix_audit_events_entity", "entity_type", "entity_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    actor_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    action: Mapped[str] = mapped_column(String(100), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    entity_id: Mapped[UUID | None] = mapped_column(Uuid)
    details: Mapped[dict[str, object]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=text("'{}'::jsonb"),
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    actor: Mapped[User] = relationship()


class CashAlertConfig(Base):
    __tablename__ = "cash_alert_config"
    __table_args__ = (
        CheckConstraint("id = 1", name="ck_cash_alert_config_singleton"),
        CheckConstraint(
            "variance_threshold_xof >= 0 AND variance_threshold_xaf >= 0",
            name="ck_cash_alert_config_nonnegative_thresholds",
        ),
        CheckConstraint(
            "open_session_hours >= 0",
            name="ck_cash_alert_config_nonnegative_hours",
        ),
    )

    id: Mapped[int] = mapped_column(SmallInteger, primary_key=True, default=1)
    variance_threshold_xof: Mapped[Decimal] = mapped_column(
        Numeric(18, 2),
        nullable=False,
        default=Decimal("0"),
        server_default="0",
    )
    variance_threshold_xaf: Mapped[Decimal] = mapped_column(
        Numeric(18, 2),
        nullable=False,
        default=Decimal("0"),
        server_default="0",
    )
    open_session_hours: Mapped[int] = mapped_column(
        SmallInteger,
        nullable=False,
        default=12,
        server_default="12",
    )
    updated_by: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    updater: Mapped[User | None] = relationship()


class CashSession(Base):
    __tablename__ = "cash_sessions"
    __table_args__ = (
        CheckConstraint("currency IN ('XOF', 'XAF')", name="ck_cash_sessions_currency"),
        CheckConstraint("opening_balance >= 0", name="ck_cash_sessions_opening_nonnegative"),
        CheckConstraint(
            "opening_expected_balance IS NULL OR opening_expected_balance >= 0",
            name="ck_cash_sessions_expected_opening_nonnegative",
        ),
        CheckConstraint(
            "(opening_expected_balance IS NULL AND opening_variance = 0) OR "
            "(opening_expected_balance IS NOT NULL AND "
            "opening_variance = opening_balance - opening_expected_balance)",
            name="ck_cash_sessions_opening_variance_consistency",
        ),
        CheckConstraint(
            "(closed_at IS NULL AND closed_by IS NULL AND theoretical_balance IS NULL "
            "AND counted_balance IS NULL AND variance IS NULL) OR "
            "(closed_at IS NOT NULL AND closed_by IS NOT NULL "
            "AND theoretical_balance IS NOT NULL AND counted_balance IS NOT NULL "
            "AND variance IS NOT NULL AND closed_by = opened_by)",
            name="ck_cash_sessions_close_consistency",
        ),
        Index(
            "uq_cash_sessions_one_open_per_point",
            "point_id",
            unique=True,
            postgresql_where=text("closed_at IS NULL"),
        ),
        Index("ix_cash_sessions_point_opened", "point_id", text("opened_at DESC")),
        Index("ix_cash_sessions_closed_at", text("closed_at DESC")),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    point_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("points_of_sale.id", ondelete="RESTRICT"),
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False)
    opened_by: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    opened_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    opening_balance: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    opening_expected_balance: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    opening_variance: Mapped[Decimal] = mapped_column(
        Numeric(18, 2),
        nullable=False,
        default=Decimal("0"),
        server_default="0",
    )
    closed_by: Mapped[UUID | None] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
    )
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    adjustment_total: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    theoretical_balance: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    counted_balance: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    variance: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))

    point: Mapped[PointOfSale] = relationship()
    opener: Mapped[User] = relationship(foreign_keys=[opened_by])
    closer: Mapped[User | None] = relationship(foreign_keys=[closed_by])
    adjustments: Mapped[list[CashSessionAdjustment]] = relationship(
        back_populates="cash_session",
        cascade="all, delete-orphan",
        order_by="CashSessionAdjustment.created_at",
    )


class CashSessionAdjustment(Base):
    __tablename__ = "cash_session_adjustments"
    __table_args__ = (
        CheckConstraint("direction IN ('in', 'out')", name="ck_cash_session_adjustments_direction"),
        CheckConstraint("amount > 0", name="ck_cash_session_adjustments_amount_positive"),
        Index("ix_cash_session_adjustments_session_created", "cash_session_id", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    cash_session_id: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("cash_sessions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    direction: Mapped[str] = mapped_column(String(3), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    recorded_by: Mapped[UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    cash_session: Mapped[CashSession] = relationship(back_populates="adjustments")
    agent: Mapped[User] = relationship()
