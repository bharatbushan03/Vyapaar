from datetime import datetime, timezone
from hashlib import scrypt, sha256
from hmac import compare_digest
from secrets import token_bytes
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models.entities import Shop
from .models.identity import Account, AccountSession, ShopMembership

ADMIN = "platform_admin"
SELLER = "shopkeeper"
CUSTOMER = "customer"
bearer = HTTPBearer(auto_error=False)


def now_utc():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def password_key(password: str, salt: bytes):
    return scrypt(password.encode(), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024 * 1024, dklen=32)


def hash_password(password: str):
    salt = token_bytes(16)
    return f"{salt.hex()}:{password_key(password, salt).hex()}"


def check_password(password: str, stored: str | None):
    salt, expected = (bytes.fromhex(value) for value in stored.split(":")) if stored else (bytes(16), bytes(32))
    return compare_digest(password_key(password, salt), expected) and stored is not None


def digest(token: str):
    return sha256(token.encode()).hexdigest()


def auth_error(message="Sign in to continue."):
    return HTTPException(401, message, headers={"WWW-Authenticate": "Bearer"})


def signed_session(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    db: Annotated[Session, Depends(get_db)],
):
    if credentials is not None and len(credentials.credentials) <= 128:
        match = db.execute(
            select(Account, AccountSession).join(AccountSession, AccountSession.account_id == Account.id).where(
                AccountSession.token_digest == digest(credentials.credentials),
                AccountSession.expires_at > now_utc(), Account.is_active.is_(True),
            )
        ).first()
        if match is not None:
            return match
    raise auth_error()


SessionIdentity = Annotated[tuple[Account, AccountSession], Depends(signed_session)]


def require_account(identity: SessionIdentity):
    return identity[0]


def require_staff(account: Annotated[Account, Depends(require_account)]):
    if account.role not in (ADMIN, SELLER):
        raise HTTPException(403, "Management access is restricted to shopkeepers and platform admins.")
    return account


def require_admin(account: Annotated[Account, Depends(require_account)]):
    if account.role != ADMIN:
        raise HTTPException(403, "Platform admin access required.")
    return account


def require_seller(identity: SessionIdentity):
    account, session = identity
    if account.role != SELLER or session.channel != "mobile":
        raise HTTPException(403, "Use the shopkeeper mobile app to fulfill orders.")
    return account


def require_customer(identity: SessionIdentity):
    account, session = identity
    if account.role != CUSTOMER or session.channel != "mobile":
        raise HTTPException(403, "Use a customer account in the mobile app.")
    return account


def require_shop_access(db: Session, account: Account, shop_id: int):
    if account.role == ADMIN:
        if db.get(Shop, shop_id) is not None:
            return
    elif account.role == SELLER and db.get(ShopMembership, (account.id, shop_id)) is not None:
        return
    raise HTTPException(404, "Shop not found.")
