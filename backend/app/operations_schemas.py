import base64
import binascii
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .auth_schemas import normalize_phone

CountryCode = Literal["SN", "TD"]
Amount = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=2)]
FeePercent = Annotated[
    Decimal,
    Field(ge=0, lt=100, max_digits=5, decimal_places=2),
]
ExchangeRate = Annotated[
    Decimal,
    Field(gt=0, max_digits=18, decimal_places=8),
]


class PointCreateRequest(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=150)]
    city: Annotated[str, Field(min_length=2, max_length=100)]
    country_code: CountryCode

    @field_validator("name", "city")
    @classmethod
    def normalize_text(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("Le nom doit contenir au moins deux caractères.")
        return normalized


class PointNameUpdateRequest(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=150)]

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("Le nom doit contenir au moins deux caractères.")
        return normalized


class PointSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    city: str
    country_code: CountryCode
    active: bool


class AgentAssignmentRequest(BaseModel):
    point_id: UUID
    agent_id: UUID


class AgentReassignmentRequest(BaseModel):
    current_point_id: UUID
    point_id: UUID
    agent_id: UUID
    reason: Annotated[str, Field(min_length=3, max_length=500)]

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("Le motif doit contenir au moins trois caractères.")
        return normalized


class AgentAssignmentSummary(BaseModel):
    point_id: UUID
    agent_id: UUID
    agent_name: str
    agent_phone: str
    point: PointSummary
    assigned_at: datetime


class FeeRuleRequest(BaseModel):
    source_country: CountryCode
    destination_country: CountryCode
    fee_percent: FeePercent
    exchange_rate: ExchangeRate
    active: bool = True
    reason: Annotated[str | None, Field(max_length=500)] = None

    @model_validator(mode="after")
    def validate_corridor(self) -> "FeeRuleRequest":
        if self.source_country == self.destination_country:
            raise ValueError("Les pays de départ et d’arrivée doivent être différents.")
        return self

    @field_validator("exchange_rate")
    @classmethod
    def enforce_parity(cls, value: Decimal) -> Decimal:
        if value != Decimal("1"):
            raise ValueError("Le taux XOF/XAF est fixé à 1:1.")
        return value


class FeeRuleSummary(BaseModel):
    source_country: CountryCode
    destination_country: CountryCode
    fee_percent: Decimal
    exchange_rate: Decimal
    active: bool


class AgentPointsResponse(BaseModel):
    assigned_points: list[PointSummary]
    available_destinations: list[PointSummary]


class OperationCreateRequest(BaseModel):
    sender_name: Annotated[str, Field(min_length=2, max_length=200)]
    sender_phone: Annotated[str, Field(min_length=8, max_length=32)] | None = None
    recipient_name: Annotated[str, Field(min_length=2, max_length=200)]
    recipient_phone: Annotated[str, Field(min_length=8, max_length=32)]
    amount_sent: Amount
    sender_pays_fee: bool = False
    source_point_id: UUID
    destination_point_id: UUID

    @field_validator("sender_name", "recipient_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("Le nom doit contenir au moins deux caractères.")
        return normalized

    @field_validator("sender_phone", "recipient_phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        return normalize_phone(value) if value else None

    @model_validator(mode="after")
    def validate_points(self) -> "OperationCreateRequest":
        if self.source_point_id == self.destination_point_id:
            raise ValueError("Les points de départ et d’arrivée doivent être différents.")
        return self


class PayoutConfirmation(BaseModel):
    identity_and_payout_confirmed: bool
    payout_method: Literal["cash", "wave"]
    payout_reference: Annotated[str, Field(min_length=1, max_length=100)] | None = None
    qr_reference: Annotated[str, Field(min_length=20, max_length=100)] | None = None
    recipient_signature_data_url: Annotated[
        str,
        Field(min_length=100, max_length=140_000),
    ] | None = None

    @field_validator("payout_reference", "qr_reference")
    @classmethod
    def normalize_reference(cls, value: str | None) -> str | None:
        normalized = value.strip() if value else None
        return normalized or None

    @field_validator("recipient_signature_data_url")
    @classmethod
    def validate_signature_data_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        prefix = "data:image/png;base64,"
        if not value.startswith(prefix):
            raise ValueError("La signature doit être une image PNG valide.")
        try:
            image = base64.b64decode(value[len(prefix) :], validate=True)
        except (binascii.Error, ValueError) as error:
            raise ValueError("La signature doit être une image PNG valide.") from error
        if (
            len(image) > 100_000
            or len(image) < 24
            or image[:8] != b"\x89PNG\r\n\x1a\n"
            or image[12:16] != b"IHDR"
        ):
            raise ValueError("La signature dépasse la taille autorisée ou est invalide.")
        width = int.from_bytes(image[16:20], "big")
        height = int.from_bytes(image[20:24], "big")
        if not 1 <= width <= 1200 or not 1 <= height <= 600:
            raise ValueError("Les dimensions de la signature ne sont pas valides.")
        return value

    @model_validator(mode="after")
    def validate_payout_reference(self) -> "PayoutConfirmation":
        if self.payout_method == "wave" and not self.payout_reference:
            raise ValueError("La référence de la transaction Wave est obligatoire.")
        if self.payout_method == "cash" and self.payout_reference:
            raise ValueError("Une référence Wave ne s’applique pas à un retrait en espèces.")
        if self.payout_method == "cash" and not self.qr_reference:
            raise ValueError("Le QR du bénéficiaire est obligatoire pour un paiement en espèces.")
        if self.payout_method == "cash" and not self.recipient_signature_data_url:
            raise ValueError("La signature du bénéficiaire est obligatoire pour un paiement en espèces.")
        if self.payout_method == "wave" and self.qr_reference:
            raise ValueError("Le QR est requis uniquement pour un paiement en espèces.")
        if self.payout_method == "wave" and self.recipient_signature_data_url:
            raise ValueError("La signature est requise uniquement pour un paiement en espèces.")
        return self


class OperationQrScanRequest(BaseModel):
    reference: Annotated[str, Field(min_length=1, max_length=100)]

    @field_validator("reference")
    @classmethod
    def normalize_reference(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("La référence du reçu est obligatoire.")
        return normalized


class OperationCancellationRequest(BaseModel):
    reason: Annotated[str, Field(min_length=3, max_length=1000)]

    @field_validator("reason")
    @classmethod
    def normalize_cancellation_reason(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("Le motif d’annulation doit contenir au moins trois caractères.")
        return normalized


class RefundConfirmation(BaseModel):
    amount: Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=2)]
    refund_confirmed: bool


class CashClosingActorSummary(BaseModel):
    id: UUID
    full_name: str
    phone: str


class CashClosingAdjustmentRequest(BaseModel):
    direction: Literal["in", "out"]
    amount: Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=2)]
    reason: Annotated[str, Field(min_length=3, max_length=500)]

    @field_validator("reason")
    @classmethod
    def normalize_adjustment_reason(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("Le motif de l’ajustement doit contenir au moins trois caractères.")
        return normalized


class CashClosingCreateRequest(BaseModel):
    point_id: UUID
    business_date: date
    opening_balance: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]
    counted_balance: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]
    adjustments: list[CashClosingAdjustmentRequest] = Field(default_factory=list, max_length=50)


class CashSessionOpenRequest(BaseModel):
    point_id: UUID
    opening_balance: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]


class CashSessionReplenishmentRequest(BaseModel):
    amount: Amount
    reason: Annotated[str, Field(min_length=3, max_length=500)]

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("La provenance doit contenir au moins trois caractères.")
        return normalized


class CashSessionCloseRequest(BaseModel):
    counted_balance: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]
    adjustments: list[CashClosingAdjustmentRequest] = Field(default_factory=list, max_length=50)


class CashClosingAdjustmentSummary(BaseModel):
    id: UUID
    direction: Literal["in", "out"]
    amount: Decimal
    reason: str
    created_at: datetime


class CashClosingSummary(BaseModel):
    id: UUID
    point: PointSummary
    business_date: date
    currency: Literal["XOF", "XAF"]
    opening_balance: Decimal
    cash_deposits: Decimal
    cash_payouts: Decimal
    adjustment_total: Decimal
    theoretical_balance: Decimal
    counted_balance: Decimal
    variance: Decimal
    closed_by: CashClosingActorSummary
    closed_at: datetime
    adjustments: list[CashClosingAdjustmentSummary]


class CashSessionAdjustmentSummary(BaseModel):
    id: UUID
    direction: Literal["in", "out"]
    amount: Decimal
    reason: str
    created_at: datetime


class CashSessionSummary(BaseModel):
    id: UUID
    point: PointSummary
    currency: Literal["XOF", "XAF"]
    opened_by: CashClosingActorSummary
    opened_at: datetime
    opening_balance: Decimal
    opening_expected_balance: Decimal | None
    opening_variance: Decimal
    closed_by: CashClosingActorSummary | None
    closed_at: datetime | None
    cash_deposits: Decimal
    cash_payouts: Decimal
    adjustment_total: Decimal | None
    theoretical_balance: Decimal | None
    counted_balance: Decimal | None
    variance: Decimal | None
    adjustments: list[CashSessionAdjustmentSummary]


class AdminPointSummary(PointSummary):
    active_cash_session: CashSessionSummary | None


class CashSessionStatusResponse(BaseModel):
    active_session: CashSessionSummary | None
    last_closed_session: CashSessionSummary | None
    history: list[CashSessionSummary]


class CashAlertSettingsRequest(BaseModel):
    variance_threshold_xof: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]
    variance_threshold_xaf: Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]
    open_session_hours: Annotated[int, Field(ge=0, le=8760)]
    reason: Annotated[str, Field(min_length=3, max_length=500)]

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value: str) -> str:
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("Le motif doit contenir au moins trois caractères.")
        return normalized


class CashAlertSettingsSummary(BaseModel):
    variance_threshold_xof: Decimal
    variance_threshold_xaf: Decimal
    open_session_hours: int
    updated_at: datetime | None
    updated_by: CashClosingActorSummary | None


class CashAlertSummary(BaseModel):
    id: str
    type: Literal["open_session", "opening_variance", "closing_variance"]
    point: PointSummary
    currency: Literal["XOF", "XAF"]
    opened_by: CashClosingActorSummary
    opened_at: datetime
    closed_at: datetime | None
    amount: Decimal | None
    threshold: Decimal | None
    elapsed_hours: int | None


class CashAlertsResponse(BaseModel):
    settings: CashAlertSettingsSummary
    alerts: list[CashAlertSummary]


class CashSessionPreview(BaseModel):
    cash_deposits: Decimal
    cash_payouts: Decimal
    wave_payouts: Decimal
    adjustment_total: Decimal
    theoretical_balance: Decimal
    currency: Literal["XOF", "XAF"]


class CashClosingPreview(BaseModel):
    point: PointSummary
    business_date: date
    currency: Literal["XOF", "XAF"]
    previous_closing_balance: Decimal | None
    cash_deposits: Decimal
    cash_payouts: Decimal


class CashClosingsResponse(BaseModel):
    items: list[CashClosingSummary]


class FinancialReportOperationRow(BaseModel):
    point_id: UUID
    point_name: str
    city: str
    currency: Literal["XOF", "XAF"]
    agent_id: UUID
    agent_name: str
    operations: int
    paid: int
    pending: int
    cancelled: int
    refunded: int
    cash_collected: Decimal
    fees: Decimal


class FinancialReportPayoutRow(BaseModel):
    point_id: UUID
    point_name: str
    city: str
    currency: Literal["XOF", "XAF"]
    agent_id: UUID
    agent_name: str
    payout_method: Literal["cash", "wave"]
    operations: int
    paid_amount: Decimal


class AdminFinancialReportResponse(BaseModel):
    start_date: date
    end_date: date
    operations: list[FinancialReportOperationRow]
    payouts: list[FinancialReportPayoutRow]
    cash_closings: list[CashClosingSummary]
    cash_sessions: list[CashSessionSummary] = Field(default_factory=list)


class AuditEventSummary(BaseModel):
    id: UUID
    action: str
    entity_type: str
    entity_id: UUID | None
    details: dict[str, object]
    created_at: datetime
    actor: CashClosingActorSummary


class AuditEventsResponse(BaseModel):
    items: list[AuditEventSummary]
    total: int
    limit: int
    offset: int


class OperationSummary(BaseModel):
    id: UUID
    receipt_number: str
    sender_name: str
    recipient_name: str
    source_country: CountryCode
    destination_country: CountryCode
    source_currency: Literal["XOF", "XAF"]
    destination_currency: Literal["XOF", "XAF"]
    amount_sent: Decimal
    fee_percent: Decimal
    fee_amount: Decimal
    exchange_rate: Decimal | None
    amount_to_receive: Decimal
    sender_pays_fee: bool
    payout_method: Literal["cash", "wave"] | None
    payout_reference: str | None
    payout_fee_amount: Decimal
    source_point: PointSummary
    destination_point: PointSummary
    status: Literal[
        "awaiting_payout",
        "paid",
        "cancelled",
        "cancelled_pending_refund",
        "cancelled_refunded",
    ]
    created_at: datetime
    paid_at: datetime | None
    qr_reference: str | None
    refund_amount: Decimal | None
    refunded_by: CashClosingActorSummary | None
    refunded_at: datetime | None


class AgentOperationSummary(OperationSummary):
    recipient_phone: str | None
    qr_verified: bool = False


class AdminOperationActorSummary(BaseModel):
    id: UUID
    full_name: str
    phone: str


class AdminOperationEventSummary(BaseModel):
    event_type: str
    reason: str | None
    created_at: datetime
    actor: AdminOperationActorSummary


class AdminOperationSummary(OperationSummary):
    sender_phone: str | None
    recipient_phone: str | None
    recorded_by: AdminOperationActorSummary
    paid_by: AdminOperationActorSummary | None
    cancelled_by: AdminOperationActorSummary | None
    cancelled_at: datetime | None
    cancellation_reason: str | None
    events: list[AdminOperationEventSummary]


class AdminOperationsResponse(BaseModel):
    items: list[AdminOperationSummary]
    total: int
    limit: int
    offset: int


class OperationReceiptSummary(OperationSummary):
    sender_phone: str | None
    recipient_phone: str | None
    recipient_signature_data_url: str | None


class RecipientInviteSummary(BaseModel):
    receipt_number: str
    sender_name: str
    recipient_name: str
    recipient_phone: str | None
    created_at: datetime
    amount_sent: Decimal
    source_currency: Literal["XOF", "XAF"]
    fee_percent: Decimal
    fee_amount: Decimal
    sender_pays_fee: bool
    source_point_name: str
    source_city: str
    amount_to_receive: Decimal
    destination_currency: Literal["XOF", "XAF"]
    destination_point_name: str
    destination_city: str
    status: Literal[
        "awaiting_payout",
        "paid",
        "cancelled",
        "cancelled_pending_refund",
        "cancelled_refunded",
    ]
    qr_reference: str | None
    paid_at: datetime | None
    payout_method: Literal["cash", "wave"] | None
    payout_reference: str | None


class ClientTransferTimelineEvent(BaseModel):
    event_type: Literal[
        "deposit_recorded",
        "payout_confirmed",
        "operation_cancelled",
        "refund_confirmed",
    ]
    created_at: datetime


class ClientOperationSummary(OperationSummary):
    direction: Literal["sent", "received"]
    timeline: list[ClientTransferTimelineEvent] = Field(default_factory=list)


class ClientOperationsResponse(BaseModel):
    items: list[ClientOperationSummary]
    total: int
    limit: int
    offset: int


class OperationsResponse(BaseModel):
    items: list[AgentOperationSummary]


class AgentOperationsResponse(BaseModel):
    items: list[OperationSummary]
    total: int
    limit: int
    offset: int


class AdminDashboardDay(BaseModel):
    day: date
    total: int
    paid: int


class AdminDashboardPeriodComparison(BaseModel):
    days: Literal[7, 30, 90]
    total: int
    paid: int
    previous_total: int
    previous_paid: int


class AdminLiquidityForecast(BaseModel):
    point: PointSummary
    currency: Literal["XOF", "XAF"]
    balance: Decimal
    average_daily_net_outflow: Decimal
    estimated_days_remaining: Decimal
    recommended_replenishment: Decimal
    observed_days: int
    history_days: int
    severity: Literal["critical", "watch"]


class AdminDashboardSummary(BaseModel):
    clients: int
    agents: int
    active_points: int
    active_assignments: int
    total_operations: int
    awaiting_payout: int
    paid_operations: int
    cancelled_operations: int
    last_seven_days: list[AdminDashboardDay]
    daily_operations: list[AdminDashboardDay]
    period_comparisons: list[AdminDashboardPeriodComparison]
    liquidity_forecasts: list[AdminLiquidityForecast]


class AgentDashboardSummary(BaseModel):
    assigned_points: int
    total_operations: int
    awaiting_payout: int
    paid_operations: int
    cancelled_operations: int
    last_seven_days: list[AdminDashboardDay]
