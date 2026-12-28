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
from ..config import settings
from ..models.identity import Account, AccountSession, CustomerProfile, ShopApplication
from ..models.entities import Shop
from ..models.identity import ShopMembership, ShopSettings, ShopRegistration
import re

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

class ShopApplicationInput(Register):
    shop_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    shop_type: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)]
    phone: Annotated[str, StringConstraints(strip_whitespace=True, min_length=7, max_length=30)]
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)

class ProfileInput(BaseModel):
    full_name: Name
    phone: Annotated[str, StringConstraints(strip_whitespace=True, min_length=7, max_length=30)]
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)]
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class DirectShopRegistration(BaseModel):
    full_name: Name
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    password: NewPassword
    mobile: Annotated[str, StringConstraints(strip_whitespace=True, min_length=7, max_length=30)]
    business_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    category: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)] = ""
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)] = ""
    state: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)] = ""
    pin_code: Annotated[str, StringConstraints(strip_whitespace=True, max_length=12)] = ""
    slug: Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)] = ""
    terms_accepted: bool

    @field_validator("email")
    @classmethod
    def valid_email(cls, email: str):
        return Login.valid_email(email)

@router.get("/dashboard-url")
def dashboard_url():
    return {"url": settings.dashboard_url or None}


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

@router.post("/shop-applications", status_code=201)
def apply_for_shop(payload: ShopApplicationInput, db: Session = Depends(get_db)):
    if db.scalar(select(Account.id).where(Account.email == payload.email)):
        raise HTTPException(409, "An account already uses this email.")
    application = ShopApplication(email=payload.email, full_name=payload.full_name,
        password_hash=hash_password(payload.password), shop_name=payload.shop_name,
        shop_type=payload.shop_type, city=payload.city, address=payload.address, phone=payload.phone,
        latitude=payload.latitude, longitude=payload.longitude)
    db.add(application)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An application already uses this email.") from None
    return {"status": "pending"}


@router.post("/shop-register", status_code=201)
def register_shop(payload: DirectShopRegistration, response: Response, db: Session = Depends(get_db)):
    if not payload.terms_accepted:
        raise HTTPException(422, "Accept the terms to create a workspace.")
    if db.scalar(select(Account.id).where(Account.email == payload.email)):
        raise HTTPException(409, "An account already uses this email.")

    base_slug = payload.slug.strip().lower() or payload.business_name
    base_slug = re.sub(r"[^a-z0-9]+", "-", base_slug.lower()).strip("-")[:140]
    if not base_slug:
        raise HTTPException(422, "Enter a valid storefront name.")
    slug = base_slug
    suffix = 2
    while db.scalar(select(Shop.id).where(Shop.slug == slug)):
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    account = Account(email=payload.email, full_name=payload.full_name,
                      password_hash=hash_password(payload.password), role="shopkeeper")
    shop = Shop(name=payload.business_name, city=payload.city, slug=slug,
                category=payload.category, address=payload.address, state=payload.state,
                pin_code=payload.pin_code, phone=payload.mobile)
    db.add_all([account, shop])
    db.flush()
    db.add_all([
        ShopMembership(account_id=account.id, shop_id=shop.id, role="owner"),
        ShopSettings(shop_id=shop.id, is_public=False),
        ShopRegistration(shop_id=shop.id, shop_type=payload.category,
                         address=payload.address, phone=payload.mobile),
    ])
    db.commit()
    return start_session(db, account, response, "management")


@router.get("/slug-availability")
def slug_availability(slug: str, db: Session = Depends(get_db)):
    normalized = re.sub(r"[^a-z0-9]+", "-", slug.lower()).strip("-")[:140]
    if len(normalized) < 3:
        return {"slug": normalized, "available": False, "reason": "Use at least 3 characters."}
    available = db.scalar(select(Shop.id).where(Shop.slug == normalized)) is None
    return {"slug": normalized, "available": available}

@router.get("/profile")
def get_profile(account: Annotated[Account, Depends(require_account)], db: Session = Depends(get_db)):
    if account.role != CUSTOMER:
        raise HTTPException(403, "Customer account required.")
    profile = db.get(CustomerProfile, account.id)
    return {"full_name": account.full_name, "phone": profile.phone if profile else "",
            "address": profile.address if profile else "", "city": profile.city if profile else "",
            "complete": profile is not None}

@router.put("/profile")
def update_profile(payload: ProfileInput, account: Annotated[Account, Depends(require_account)], db: Session = Depends(get_db)):
    if account.role != CUSTOMER:
        raise HTTPException(403, "Customer account required.")
    profile = db.get(CustomerProfile, account.id)
    if profile is None:
        profile = CustomerProfile(account_id=account.id, phone=payload.phone, address=payload.address, city=payload.city)
        db.add(profile)
    else:
        profile.phone, profile.address, profile.city = payload.phone, payload.address, payload.city
    account.full_name = payload.full_name
    db.commit()
    return {"full_name": account.full_name, "phone": profile.phone, "address": profile.address, "city": profile.city, "complete": True}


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
