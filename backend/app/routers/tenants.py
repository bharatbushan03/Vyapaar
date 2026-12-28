from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from ..access import ADMIN, SELLER, require_admin, require_shop_access, require_staff
from ..config import settings
from ..database import get_db
from ..models.entities import Customer, PickupOrder, Product, Shop, Transaction
from ..models.identity import Account, PickupLocation, ShopMembership, ShopSettings, ShopApplication, ShopRegistration
from .auth import Login, Name, Register, create_account

DEMO_STORE = "Vyapaar Demo Market"
DEMO_CITY = "Jammu"

router = APIRouter(prefix="/api/v1")
Staff = Annotated[Account, Depends(require_staff)]
Admin = Annotated[Account, Depends(require_admin)]
DB = Annotated[Session, Depends(get_db)]

@router.get("/platform/shop-applications")
def list_applications(_account: Admin, db: DB):
    applications = db.scalars(select(ShopApplication).where(ShopApplication.status == "pending").order_by(ShopApplication.id))
    return [{"id": a.id, "email": a.email, "full_name": a.full_name, "shop_name": a.shop_name,
             "shop_type": a.shop_type, "city": a.city, "address": a.address, "phone": a.phone,
             "latitude": a.latitude, "longitude": a.longitude} for a in applications]

@router.post("/platform/shop-applications/{application_id}/approve")
def approve_application(application_id: int, _account: Admin, db: DB):
    application = db.scalar(select(ShopApplication).where(ShopApplication.id == application_id).with_for_update())
    if application is None or application.status != "pending":
        raise HTTPException(404, "Pending application not found.")
    if db.scalar(select(Account.id).where(Account.email == application.email)):
        raise HTTPException(409, "An account already uses this email.")
    account = Account(email=application.email, full_name=application.full_name,
                      password_hash=application.password_hash, role=SELLER)
    shop = Shop(name=application.shop_name, city=application.city)
    db.add_all([account, shop])
    db.flush()
    db.add_all([ShopMembership(account_id=account.id, shop_id=shop.id),
                ShopSettings(shop_id=shop.id, is_public=False),
                ShopRegistration(shop_id=shop.id, shop_type=application.shop_type,
                                 address=application.address, phone=application.phone)])
    if application.latitude is not None and application.longitude is not None:
        db.add(PickupLocation(shop_id=shop.id, latitude=application.latitude, longitude=application.longitude))
    application.status = "approved"
    application.password_hash = ""
    db.commit()
    return {"status": "approved", "shop_id": shop.id}


class ShopInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    city: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    is_public: bool = False
    slug: str | None = Field(default=None, max_length=160)
    category: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=4000)
    address: str = Field(default="", max_length=300)
    state: str = Field(default="", max_length=100)
    pin_code: str = Field(default="", max_length=12)
    phone: str = Field(default="", max_length=30)
    whatsapp_number: str = Field(default="", max_length=30)
    theme: str = Field(default="forest", max_length=30)


class MemberInput(BaseModel):
    email: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254)]
    full_name: Name | None = None
    password: str | None = Field(default=None, min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str):
        return Login.valid_email(value)


def visibility():
    ids = [int(part) for value in settings.storefront_shop_ids.split(",")
           if (part := value.strip()).isascii() and part.isdecimal() and len(part) <= 10 and int(part) <= 2_147_483_647]
    default = or_(Shop.id.in_(ids), (Shop.name == DEMO_STORE) & (Shop.city == DEMO_CITY))
    return func.coalesce(ShopSettings.is_public, default)


def shop_data(shop: Shop, public: bool):
    return {"id": shop.id, "name": shop.name, "city": shop.city, "is_public": public,
            "slug": shop.slug, "category": shop.category, "description": shop.description,
            "address": shop.address, "state": shop.state, "pin_code": shop.pin_code,
            "phone": shop.phone, "whatsapp_number": shop.whatsapp_number,
            "theme": shop.theme}


@router.get("/shops")
def list_shops(account: Staff, db: DB):
    query = (select(Shop, visibility(), PickupLocation).outerjoin(ShopSettings, ShopSettings.shop_id == Shop.id)
             .outerjoin(PickupLocation, PickupLocation.shop_id == Shop.id))
    if account.role != ADMIN:
        query = query.join(ShopMembership, ShopMembership.shop_id == Shop.id).where(
            ShopMembership.account_id == account.id,
        )
    return [{**shop_data(shop, public), **coordinates(pin)} for shop, public, pin in db.execute(
        query.order_by((Shop.name == DEMO_STORE).desc(), Shop.name, Shop.id)
    )]


class LocationInput(BaseModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)


def coordinates(pin: PickupLocation | None):
    return {"latitude": pin.latitude, "longitude": pin.longitude} if pin else {}


@router.put("/shops/{shop_id}/pickup-location")
def set_pickup_location(shop_id: int, payload: LocationInput, account: Staff, db: DB):
    require_shop_access(db, account, shop_id)
    db.execute(select(Shop.id).where(Shop.id == shop_id).with_for_update())
    db.merge(PickupLocation(shop_id=shop_id, **payload.model_dump()))
    db.commit()
    return payload


@router.get("/platform/overview")
def platform_overview(_account: Admin, db: DB):
    product_count = select(func.count(Product.id)).where(
        Product.shop_id == Shop.id, Product.status == "active",
    ).scalar_subquery()
    low_stock_count = select(func.count(Product.id)).where(
        Product.shop_id == Shop.id, Product.status == "active", Product.quantity <= 5,
    ).scalar_subquery()
    customer_count = select(func.count(Customer.id)).where(Customer.shop_id == Shop.id).scalar_subquery()
    active_orders = select(func.count(PickupOrder.id)).where(
        PickupOrder.shop_id == Shop.id, PickupOrder.status.in_(("placed", "ready")),
    ).scalar_subquery()
    sales_count = select(func.count(Transaction.id)).where(
        Transaction.shop_id == Shop.id, Transaction.status == "completed",
    ).scalar_subquery()
    revenue = select(func.coalesce(func.sum(Transaction.total_amount), 0)).where(
        Transaction.shop_id == Shop.id, Transaction.status == "completed",
    ).scalar_subquery()
    results = db.execute(select(
        Shop, visibility(), product_count, low_stock_count, customer_count, active_orders, sales_count, revenue,
    ).outerjoin(ShopSettings, ShopSettings.shop_id == Shop.id).order_by(Shop.name, Shop.id))
    return [{
        **shop_data(shop, public), "product_count": products, "low_stock_count": low_stock, "customer_count": customers,
        "active_orders": orders, "sales_count": sales, "sales_revenue": float(revenue),
    } for shop, public, products, low_stock, customers, orders, sales, revenue in results]


@router.post("/platform/shops", status_code=201)
def create_shop(payload: ShopInput, _account: Admin, db: DB):
    shop = Shop(name=payload.name, city=payload.city)
    db.add(shop)
    db.flush()
    db.add(ShopSettings(shop_id=shop.id, is_public=payload.is_public))
    response = shop_data(shop, payload.is_public)
    db.commit()
    return response


@router.put("/shops/{shop_id}")
def update_shop(shop_id: int, payload: ShopInput, account: Staff, db: DB):
    require_shop_access(db, account, shop_id)
    shop = db.scalar(select(Shop).where(Shop.id == shop_id).with_for_update())
    shop.name = payload.name
    shop.city = payload.city
    # Publishing from the console supplies only name, city and visibility.
    # Preserve the registration details unless the owner explicitly updates them.
    for field in ("category", "description", "address", "state", "pin_code", "phone", "whatsapp_number", "theme"):
        if field in payload.model_fields_set:
            setattr(shop, field, getattr(payload, field))
    if payload.slug:
        normalized = "-".join(part for part in payload.slug.lower().split() if part)
        normalized = "".join(char if char.isalnum() or char == "-" else "-" for char in normalized).strip("-")
        if len(normalized) < 3:
            raise HTTPException(422, "Storefront slug must contain at least 3 characters.")
        existing = db.scalar(select(Shop.id).where(Shop.slug == normalized, Shop.id != shop_id))
        if existing:
            raise HTTPException(409, "That storefront slug is already in use.")
        shop.slug = normalized
    config = db.get(ShopSettings, shop_id)
    if config is None:
        db.add(ShopSettings(shop_id=shop_id, is_public=payload.is_public))
    else:
        config.is_public = payload.is_public
    response = shop_data(shop, payload.is_public)
    db.commit()
    return response


@router.get("/platform/shops/{shop_id}/members")
def list_members(shop_id: int, account: Admin, db: DB):
    require_shop_access(db, account, shop_id)
    members = db.scalars(select(Account).join(ShopMembership, ShopMembership.account_id == Account.id)
                        .where(ShopMembership.shop_id == shop_id).order_by(Account.full_name))
    return [member_data(member) for member in members]


def member_data(member: Account):
    return {"id": member.id, "email": member.email, "full_name": member.full_name}


@router.post("/platform/shops/{shop_id}/members", status_code=201)
def add_member(shop_id: int, payload: MemberInput, account: Admin, db: DB):
    require_shop_access(db, account, shop_id)
    member = db.scalar(select(Account).where(Account.email == payload.email).with_for_update())
    if member is None:
        if not payload.full_name or not payload.password:
            raise HTTPException(422, "Supply a name and a password of at least 12 characters for a new shopkeeper.")
        member = create_account(db, Register(
            full_name=payload.full_name, email=payload.email, password=payload.password,
        ), SELLER)
    elif member.role != SELLER or not member.is_active:
        raise HTTPException(409, "This email cannot be assigned as a shopkeeper.")
    if db.get(ShopMembership, (member.id, shop_id)) is None:
        db.add(ShopMembership(account_id=member.id, shop_id=shop_id))
    response = member_data(member)
    db.commit()
    return response


@router.delete("/platform/shops/{shop_id}/members/{member_id}", status_code=204)
def remove_member(shop_id: int, member_id: int, account: Admin, db: DB):
    require_shop_access(db, account, shop_id)
    db.execute(delete(ShopMembership).where(
        ShopMembership.shop_id == shop_id, ShopMembership.account_id == member_id,
    ))
    db.commit()
