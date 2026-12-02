from datetime import datetime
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

    @model_validator(mode="after")
    def validate_corridor(self) -> "FeeRuleRequest":
        if self.source_country == self.destination_country:
            raise ValueError("Les pays de départ et d’arrivée doivent être différents.")
        return self


class FeeRuleSummary(BaseModel):
    source_country: CountryCode
    destination_country: CountryCode
    fee_percent: Decimal
    exchange_rate: Decimal | None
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
    identity_and_cash_confirmed: bool


class OperationQrScanRequest(BaseModel):
    reference: Annotated[str, Field(min_length=1, max_length=100)]

    @field_validator("reference")
    @classmethod
    def normalize_reference(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("La référence du reçu est obligatoire.")
        return normalized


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
    source_point: PointSummary
    destination_point: PointSummary
    status: Literal["awaiting_payout", "paid", "cancelled"]
    created_at: datetime
    paid_at: datetime | None
    qr_reference: str | None


class OperationsResponse(BaseModel):
    items: list[OperationSummary]
