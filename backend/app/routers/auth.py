import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..auth_schemas import AccountProvisionRequest, AuthResponse, LoginRequest, UserSummary
from ..database import DatabaseSession
from ..models import AuditEvent, Role, User
from ..security import (
    CSRF_COOKIE_NAME,
    CurrentUser,
    clear_auth_cookies,
    hash_password,
    require_csrf,
    require_roles,
    set_auth_cookies,
    verify_login_password,
    verify_request_origin,
)
from ..settings import settings

router = APIRouter(prefix="/api")


def serialize_user(user: User) -> UserSummary:
    return UserSummary(
        id=user.id,
        full_name=user.full_name,
        phone=user.phone,
        role=user.role.name,
    )


@router.post(
    "/auth/login",
    response_model=AuthResponse,
    dependencies=[Depends(verify_request_origin)],
)
async def login(
    payload: LoginRequest,
    response: Response,
    session: DatabaseSession,
) -> AuthResponse:
    user = await session.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(User.phone == payload.phone, User.status == "active")
    )
    password_is_valid = verify_login_password(
        payload.password,
        user.password_hash if user else None,
    )
    if user is None or not password_is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Téléphone ou mot de passe incorrect.",
        )

    csrf_token = set_auth_cookies(response, user.id)
    return AuthResponse(user=serialize_user(user), csrf_token=csrf_token)


@router.get("/auth/me", response_model=AuthResponse)
async def current_session(
    request: Request,
    response: Response,
    user: CurrentUser,
) -> AuthResponse:
    csrf_token = request.cookies.get(CSRF_COOKIE_NAME)
    if not csrf_token:
        csrf_token = secrets.token_urlsafe(32)
        response.set_cookie(
            CSRF_COOKIE_NAME,
            csrf_token,
            max_age=settings.access_token_minutes * 60,
            httponly=True,
            secure=settings.auth_cookie_secure,
            samesite=settings.auth_cookie_samesite,
            path="/",
        )
    return AuthResponse(user=serialize_user(user), csrf_token=csrf_token)


@router.post(
    "/auth/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_csrf)],
)
async def logout() -> Response:
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_auth_cookies(response)
    return response


@router.post(
    "/admin/users",
    response_model=UserSummary,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def create_account(
    payload: AccountProvisionRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> UserSummary:
    role = await session.scalar(select(Role).where(Role.name == payload.role))
    if role is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le rôle demandé n’est pas configuré.",
        )

    user = User(
        full_name=payload.full_name,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        role=role,
        status="active",
    )
    session.add(user)
    try:
        await session.flush()
        session.add(
            AuditEvent(
                actor_id=actor.id,
                action="account_created",
                entity_type="user",
                entity_id=user.id,
                details={
                    "full_name": user.full_name,
                    "phone": user.phone,
                    "role": payload.role,
                    "reason": "Création d’un compte d’équipe ou client par un administrateur.",
                },
            )
        )
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte utilise déjà ce numéro de téléphone.",
        ) from error

    return serialize_user(user)
