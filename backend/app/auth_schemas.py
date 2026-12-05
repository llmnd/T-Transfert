import re
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

PhoneNumber = Annotated[str, Field(min_length=8, max_length=32)]
Password = Annotated[str, Field(min_length=12, max_length=128)]
LoginPassword = Annotated[str, Field(min_length=1, max_length=128)]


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
    password: Password | None = None

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        return normalize_phone(value)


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


class AuthResponse(BaseModel):
    user: UserSummary
    csrf_token: str
