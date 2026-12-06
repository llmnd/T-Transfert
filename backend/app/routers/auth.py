import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload

from ..auth_schemas import (
    AccountProvisionRequest,
    AdminAccountUpdateResponse,
    AdminAccountUpdateRequest,
    AuthResponse,
    LoginRequest,
    PasswordChangeRequest,
    ProfileUpdateRequest,
    UserSummary,
)
from ..database import DatabaseSession
from ..models import AuditEvent, CashSession, PointAgent, Role, User
from ..security import (
    CSRF_COOKIE_NAME,
    CurrentUser,
    clear_auth_cookies,
    hash_password,
    require_csrf,
    require_roles,
    set_auth_cookies,
    verify_login_password,
    verify_password,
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
        address=user.address,
        country_code=user.country_code,
        city=user.city,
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

    csrf_token = set_auth_cookies(response, user.id, user.auth_version or 0)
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


@router.patch(
    "/auth/profile",
    response_model=UserSummary,
    dependencies=[Depends(require_csrf)],
)
async def update_own_profile(
    payload: ProfileUpdateRequest,
    user: CurrentUser,
    session: DatabaseSession,
) -> UserSummary:
    previous_name = user.full_name
    user.full_name = payload.full_name
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="profile_updated",
            entity_type="user",
            entity_id=user.id,
            details={
                "previous_full_name": previous_name,
                "full_name": user.full_name,
            },
        )
    )
    await session.commit()
    return serialize_user(user)


@router.post(
    "/auth/change-password",
    response_model=AuthResponse,
    dependencies=[Depends(require_csrf)],
)
async def change_own_password(
    payload: PasswordChangeRequest,
    user: CurrentUser,
    session: DatabaseSession,
    response: Response,
) -> AuthResponse:
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Le mot de passe actuel est incorrect.",
        )
    if verify_password(payload.new_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Choisissez un nouveau mot de passe différent de l’actuel.",
        )

    user.password_hash = hash_password(payload.new_password)
    user.auth_version = (user.auth_version or 0) + 1
    session.add(
        AuditEvent(
            actor_id=user.id,
            action="profile_password_changed",
            entity_type="user",
            entity_id=user.id,
            details={"reason": "Changement du mot de passe par son titulaire."},
        )
    )
    await session.commit()
    csrf_token = set_auth_cookies(response, user.id, user.auth_version)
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
        address=payload.address,
        country_code=payload.country_code,
        city=payload.city,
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
                    "address": user.address,
                    "country_code": user.country_code,
                    "city": user.city,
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


@router.get(
    "/admin/users",
    response_model=list[UserSummary],
    dependencies=[Depends(require_roles("admin"))],
)
async def list_accounts(session: DatabaseSession) -> list[UserSummary]:
    users = await session.scalars(
        select(User)
        .options(selectinload(User.role))
        .order_by(User.role_id, User.full_name, User.phone)
    )
    return [serialize_user(user) for user in users]


@router.patch(
    "/admin/users/{user_id}",
    response_model=AdminAccountUpdateResponse,
    dependencies=[Depends(require_roles("admin")), Depends(require_csrf)],
)
async def update_account(
    user_id: UUID,
    payload: AdminAccountUpdateRequest,
    actor: CurrentUser,
    session: DatabaseSession,
) -> AdminAccountUpdateResponse:
    user = await session.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(User.id == user_id)
        .with_for_update()
    )
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Compte introuvable.")
    if actor.id == user.id and payload.password is not None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Utilisez le formulaire sécurisé de votre profil pour changer votre mot de passe.",
        )
    target_role = payload.role or user.role.name
    role_changed = target_role != user.role.name
    if actor.id == user.id and role_changed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Vous ne pouvez pas modifier votre propre rôle.",
        )
    if payload.phone != user.phone and not payload.phone_verified:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Vérifiez le nouveau numéro auprès de son titulaire avant de l’enregistrer.",
        )
    location = (payload.address, payload.country_code, payload.city)
    if target_role == "agent" and any(value is None for value in location):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="L’adresse, le pays et la ville sont requis pour un agent.",
        )
    if target_role != "agent" and any(value is not None for value in location):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Les informations de localisation sont réservées aux agents.",
        )
    if user.role.name == "admin" and target_role != "admin":
        admin_count = await session.scalar(
            select(func.count(User.id))
            .join(User.role)
            .where(User.status == "active", Role.name == "admin")
        )
        if admin_count is not None and admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Le dernier administrateur actif ne peut pas perdre son rôle.",
            )
    assignment_ended = False
    if user.role.name == "agent" and (
        target_role != "agent" or payload.country_code != user.country_code
    ):
        active_assignment = await session.scalar(
            select(PointAgent)
            .options(selectinload(PointAgent.point))
            .where(
                PointAgent.agent_id == user.id,
                PointAgent.ended_at.is_(None),
            )
            .with_for_update()
        )
        if active_assignment is not None and target_role != "agent":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Terminez l’affectation actuelle avant de retirer le rôle d’agent."
                ),
            )
        if (
            active_assignment is not None
            and active_assignment.point.country_code != payload.country_code
        ):
            open_session = await session.scalar(
                select(CashSession.id)
                .where(
                    CashSession.point_id == active_assignment.point_id,
                    CashSession.opened_by == user.id,
                    CashSession.closed_at.is_(None),
                )
                .with_for_update()
            )
            if open_session is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="L’agent doit clôturer sa caisse avant de changer de pays.",
                )
            now = datetime.now(timezone.utc)
            active_assignment.ended_at = max(
                now,
                active_assignment.assigned_at + timedelta(microseconds=1),
            )
            session.add(
                AuditEvent(
                    actor_id=actor.id,
                    action="agent_assignment_ended",
                    entity_type="point_assignment",
                    entity_id=user.id,
                    details={
                        "point_id": str(active_assignment.point_id),
                        "agent_id": str(user.id),
                        "ended_at": active_assignment.ended_at.isoformat(),
                        "reason": (
                            "Fin automatique de l’affectation lors du changement de pays "
                            "de l’agent."
                        ),
                    },
                    created_at=now,
                )
            )
            assignment_ended = True

    role = user.role
    if role_changed:
        role = await session.scalar(select(Role).where(Role.name == target_role))
        if role is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Le rôle demandé n’est pas configuré.",
            )

    previous_name = user.full_name
    previous_phone = user.phone
    previous_role = user.role.name
    user.full_name = payload.full_name
    user.phone = payload.phone
    user.role = role
    user.address = payload.address if target_role == "agent" else None
    user.country_code = payload.country_code if target_role == "agent" else None
    user.city = payload.city if target_role == "agent" else None
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)
    if payload.password is not None or role_changed:
        user.auth_version = (user.auth_version or 0) + 1
    session.add(
        AuditEvent(
            actor_id=actor.id,
            action="account_profile_updated",
            entity_type="user",
            entity_id=user.id,
            details={
                "previous_full_name": previous_name,
                "full_name": user.full_name,
                "previous_phone": previous_phone,
                "phone": user.phone,
                "phone_verified": payload.phone_verified,
                "previous_role": previous_role,
                "role": user.role.name,
                "address": user.address,
                "country_code": user.country_code,
                "city": user.city,
                "password_reset": payload.password is not None,
            },
        )
    )
    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte utilise déjà ce numéro de téléphone.",
        ) from error
    return AdminAccountUpdateResponse(
        **serialize_user(user).model_dump(),
        assignment_ended=assignment_ended,
    )
