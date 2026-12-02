import asyncio
from getpass import getpass

from sqlalchemy import select

from .auth_schemas import AccountProvisionRequest
from .database import engine, session_factory
from .models import Role, User
from .security import hash_password


async def create_initial_admin() -> None:
    name = input("Nom complet de l’administrateur : ").strip()
    phone = input("Téléphone international (ex. +221770000000) : ").strip()
    password = getpass("Mot de passe (12 caractères minimum) : ")
    confirmation = getpass("Confirmer le mot de passe : ")
    if password != confirmation:
        raise ValueError("Les mots de passe ne correspondent pas.")

    account = AccountProvisionRequest(
        full_name=name,
        phone=phone,
        password=password,
        role="admin",
    )

    async with session_factory() as session:
        existing = await session.scalar(select(User.id).where(User.phone == account.phone))
        if existing is not None:
            raise ValueError("Un compte utilise déjà ce numéro.")

        role = await session.scalar(select(Role).where(Role.name == "admin"))
        if role is None:
            raise RuntimeError("Le rôle admin est absent. Applique d’abord la migration Alembic.")

        session.add(
            User(
                full_name=account.full_name,
                phone=account.phone,
                password_hash=hash_password(account.password),
                role=role,
                status="active",
            )
        )
        await session.commit()

    print(f"Compte administrateur créé pour {account.phone}.")


if __name__ == "__main__":
    async def main() -> None:
        try:
            await create_initial_admin()
        finally:
            await engine.dispose()

    asyncio.run(main())
