from datetime import timedelta
from secrets import token_urlsafe
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..access import ADMIN, CUSTOMER, auth_error, bearer, check_password, digest, hash_password, now_utc, require_account
from ..database import get_db
from ..models.identity import Account, AccountSession

router = APIRouter(prefix="/api/v1/auth")
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
NewPassword = Annotated[str, Field(min_length=12, max_length=128)]


class Login(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    password: str = Field(min_length=1, max_length=128)
    channel: Literal["management", "mobile"] = "mobile"

    @field_validator("email")
    @classmethod
    def valid_email(cls, email: str):
        username, separator, domain = email.partition("@")
        if not username or not separator or "@" in domain or "." not in domain or any(c.isspace() for c in email):
            raise ValueError("Enter a valid email address.")
        return email


class Register(Login):
    full_name: Name
    password: NewPassword


def account_info(account: Account):
    return {"id": account.id, "email": account.email, "full_name": account.full_name, "role": account.role}


def create_account(db: Session, form: Register, role: str):
    account = Account(email=form.email, full_name=form.full_name, password_hash=hash_password(form.password), role=role)
    db.add(account)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "An account already uses this email.") from None
    return account


def start_session(db: Session, account: Account, response: Response, channel: str):
    token = token_urlsafe(32)
    now = now_utc()
    db.execute(delete(AccountSession).where(
        AccountSession.account_id == account.id, AccountSession.expires_at <= now,
    ))
    db.add(AccountSession(token_digest=digest(token), account_id=account.id, expires_at=now + timedelta(hours=12), channel=channel))
    result = {"access_token": token, "account": account_info(account)}
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("/register", status_code=201)
def register(payload: Register, response: Response, db: Session = Depends(get_db)):
    return start_session(db, create_account(db, payload, CUSTOMER), response, 'mobile')


@router.post("/login")
def login(payload: Login, response: Response, db: Session = Depends(get_db)):
    account = db.scalar(select(Account).where(Account.email == payload.email))
    if not check_password(payload.password, account.password_hash if account else None) or not account.is_active:
        raise auth_error("Email or password is incorrect.")
    if (payload.channel == "management" and account.role == CUSTOMER) or (
        payload.channel == "mobile" and account.role == ADMIN
    ):
        raise HTTPException(403, "Use the app for your account type.")
    return start_session(db, account, response, payload.channel)


@router.get("/me")
def me(account: Account = Depends(require_account)):
    return account_info(account)


@router.post("/logout", status_code=204)
def logout(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)], db: Session = Depends(get_db)):
    if credentials is not None and len(credentials.credentials) <= 128:
        db.execute(delete(AccountSession).where(AccountSession.token_digest == digest(credentials.credentials)))
        db.commit()
