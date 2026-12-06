import re
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PhoneNumber = Annotated[str, Field(min_length=8, max_length=32)]
Password = Annotated[str, Field(min_length=12, max_length=128)]
LoginPassword = Annotated[str, Field(min_length=1, max_length=128)]
CountryCode = Literal["SN", "TD"]


def normalize_phone(value: str) -> str:
    normalized = re.sub(r"[\s().-]", "", value)
    if re.fullmatch(r"\+[1-9][0-9]{7,14}", normalized) is None:
        raise ValueError("Le numéro doit être au format international, par exemple +221770000000.")
    return normalized


class LoginRequest(BaseModel):
    phone: PhoneNumber
    password: LoginPassword

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone(value)


class AccountProvisionRequest(BaseModel):
    full_name: Annotated[str, Field(min_length=2, max_length=200)]
    phone: PhoneNumber
    password: Password
    role: Literal["agent", "admin", "client"]
    address: Annotated[str, Field(min_length=3, max_length=255)] | None = None
    country_code: CountryCode | None = None
    city: Annotated[str, Field(min_length=2, max_length=100)] | None = None

    @model_validator(mode="after")
    def validate_agent_location(self) -> "AccountProvisionRequest":
        location = (self.address, self.country_code, self.city)
        if self.role == "agent" and any(value is None for value in location):
            raise ValueError("L’adresse, le pays et la ville sont requis pour un agent.")
        if self.role != "agent" and any(value is not None for value in location):
            raise ValueError("Les informations de localisation sont réservées aux agents.")
        return self

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        name = value.strip()
        if len(name) < 2:
            raise ValueError("Le nom doit contenir au moins deux caractères.")
        return name

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone(value)

    @field_validator("address")
    @classmethod
    def normalize_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("L’adresse doit contenir au moins trois caractères.")
        return normalized

    @field_validator("city")
    @classmethod
    def normalize_city(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("La ville doit contenir au moins deux caractères.")
        return normalized


class ProfileUpdateRequest(BaseModel):
    full_name: Annotated[str, Field(min_length=2, max_length=200)]

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        name = value.strip()
        if len(name) < 2:
            raise ValueError("Le nom doit contenir au moins deux caractères.")
        return name


class AdminAccountUpdateRequest(ProfileUpdateRequest):
    phone: PhoneNumber
    role: Literal["agent", "admin", "client"] | None = None
    phone_verified: bool = False
    password: Password | None = None
    address: Annotated[str, Field(min_length=3, max_length=255)] | None = None
    country_code: CountryCode | None = None
    city: Annotated[str, Field(min_length=2, max_length=100)] | None = None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone(value)

    @field_validator("address")
    @classmethod
    def normalize_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if len(normalized) < 3:
            raise ValueError("L’adresse doit contenir au moins trois caractères.")
        return normalized

    @field_validator("city")
    @classmethod
    def normalize_city(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        if len(normalized) < 2:
            raise ValueError("La ville doit contenir au moins deux caractères.")
        return normalized


class PasswordChangeRequest(BaseModel):
    current_password: LoginPassword
    new_password: Password


class RecipientInviteAccountRequest(BaseModel):
    full_name: Annotated[str, Field(min_length=2, max_length=200)]
    password: Password

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        name = value.strip()
        if len(name) < 2:
            raise ValueError("Le nom doit contenir au moins deux caractères.")
        return name


class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str
    phone: str
    role: str
    address: str | None = None
    country_code: CountryCode | None = None
    city: str | None = None


class AdminAccountUpdateResponse(UserSummary):
    assignment_ended: bool


class AuthResponse(BaseModel):
    user: UserSummary
    csrf_token: str
