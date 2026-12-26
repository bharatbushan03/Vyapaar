"""Authenticated, shop-scoped basket negotiation. Only confirm() reserves inventory."""
from datetime import timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, model_validator
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from ..access import CUSTOMER, SELLER, digest, now_utc, require_account, require_customer, require_shop_access
from ..database import get_db
from ..models.entities import PickupOrder, Product, Shop
from ..models.identity import Account, CustomerProfile
from ..models.payments import PickupPayment, ShopPaymentAccount
from ..models.whatsapp import WhatsAppChannel, WhatsAppOrderDraft as Draft
from ..services import cashfree
from ..services.pickup_payments import order_items
from ..services.whatsapp import basket_message, business_number, order_message, storefront_url, total
from .storefront import (CartLine, MAX_PRICE, PENNY, PlaceOrder, catalog_products, checkout,
                         order_dict, public_shop, quantity_step)


def private(response: Response):
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(prefix="/api/v1/whatsapp", dependencies=[Depends(private)])
DB = Annotated[Session, Depends(get_db)]
Identity = Annotated[Account, Depends(require_account)]
Buyer = Annotated[Account, Depends(require_customer)]
OPEN = ("pending", "accepted", "revision_requested")


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Channel(Input):
    enabled: StrictBool
    number: str = Field(max_length=33, default="")

    @model_validator(mode="after")
    def normalize(self):
        if self.number or self.enabled:
            self.number = business_number(self.number)
        return self


class Line(CartLine):
    model_config = ConfigDict(extra="forbid")


class RequestBasket(Input):
    shop_id: int = Field(gt=0)
    pickup_at: AwareDatetime
    items: list[Line] = Field(min_length=1, max_length=25)


class Link(Input):
    token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class Revision(Input):
    version: int = Field(ge=1)
    action: Literal["accept", "revise", "reject"]
    items: list[Line] | None = Field(default=None, min_length=1, max_length=25)


class Confirmation(Input):
    version: int = Field(ge=1)
    payment_mode: Literal["pickup", "online"]
    payment_phone: str | None = Field(default=None, pattern=r"^[6-9][0-9]{9}$")


def seller(db, account, shop_id):
    # Management and mobile seller sessions may review. Fulfilment remains mobile-only.
    if account.role != SELLER:
        raise HTTPException(403, "Shopkeeper access required.")
    require_shop_access(db, account, shop_id)


def authorize(db, user, draft):
    if draft is None:
        raise HTTPException(404, "Basket not found.")
    if user.role == SELLER:
        seller(db, user, draft.shop_id)
    elif user.role != CUSTOMER or draft.account_id != user.id:
        raise HTTPException(404, "Basket not found.")


def channel(db, shop_id):
    public_shop(db, shop_id)
    row = db.scalar(select(WhatsAppChannel).where(WhatsAppChannel.shop_id == shop_id).with_for_update())
    if not row or not row.enabled:
        raise HTTPException(409, "WhatsApp ordering is disabled for this store.")
    return row


@router.get("/shops/{shop_id}")
def read_channel(shop_id: int, db: DB, user: Identity):
    seller(db, user, shop_id)
    row = db.get(WhatsAppChannel, shop_id)
    return {"enabled": bool(row and row.enabled), "number": row.number if row else "",
            "storefront_url": storefront_url(shop_id)}


@router.put("/shops/{shop_id}")
def save_channel(shop_id: int, data: Channel, db: DB, user: Identity):
    seller(db, user, shop_id)
    link = storefront_url(shop_id)
    db.execute(select(Shop.id).where(Shop.id == shop_id).with_for_update())
    db.merge(WhatsAppChannel(shop_id=shop_id, **data.model_dump()))
    db.commit()
    return {**data.model_dump(), "storefront_url": link}


def product_map(db, shop_id, ids):
    return {p.id: p for p in db.scalars(catalog_products(shop_id).where(Product.id.in_(ids)))}


def snapshot(product, qty):
    price = Decimal(str(product.price)).quantize(PENNY, rounding=ROUND_HALF_UP)
    subtotal = (price * qty).quantize(PENNY, rounding=ROUND_HALF_UP)
    if subtotal > Decimal(str(MAX_PRICE)):
        raise HTTPException(422, "An order line exceeds the supported amount.")
    return {"product_id": product.id, "name": product.name, "unit": product.unit, "quantity": float(qty),
            "price": float(price), "subtotal": float(subtotal)}


def quote(db, shop_id, items):
    ids = [i.product_id for i in items]
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "Use one line per product.")
    catalog = product_map(db, shop_id, ids)
    lines = []
    for item in items:
        product = catalog.get(item.product_id)
        if not product or Decimal(str(product.quantity or 0)) < item.quantity:
            raise HTTPException(409, "Insufficient stock or product unavailable. Refresh and adjust the basket.")
        if item.quantity % quantity_step(product.unit):
            raise HTTPException(422, f"Check the selling unit for {product.name}.")
        lines.append(snapshot(product, item.quantity))
    return lines


def status(draft):
    return "expired" if draft.status in OPEN and draft.expires_at <= now_utc() else draft.status


def live(draft):
    if draft.expires_at <= now_utc() or draft.status == "expired":
        raise HTTPException(410, "This basket link has expired. Request a new basket.")


def get_draft(db, user, draft_id, lock=False):
    query = select(Draft).where(Draft.id == str(draft_id))
    draft = db.scalar(query.with_for_update() if lock else query)
    authorize(db, user, draft)
    return draft


def overview(draft):
    return {"id": draft.id, "reference": draft.id[:8].upper(), "shop_id": draft.shop_id,
            "status": status(draft), "version": draft.version, "pickup_at": draft.pickup_at.isoformat()+"Z",
            "expires_at": draft.expires_at.isoformat()+"Z", "order_id": draft.confirmed_order_id,
            "total": total(draft.proposed or draft.requested)}


def receipt(db, draft):
    order = db.get(PickupOrder, draft.confirmed_order_id)
    return order_dict(order, order_items(db, order), db.get(PickupPayment, order.id))


def details(db, user, draft):
    result = overview(draft)
    result.update(shop_name=db.get(Shop, draft.shop_id).name, requested=draft.requested, proposed=draft.proposed,
                  online_payments=bool(cashfree.configured() and db.get(ShopPaymentAccount, draft.shop_id)))
    if user.role == SELLER:
        buyer = db.get(Account, draft.account_id)
        profile = db.get(CustomerProfile, draft.account_id)
        result["customer"] = {"name": buyer.full_name, "phone": profile.phone if profile else None}
    if draft.confirmed_order_id:
        result["order"] = receipt(db, draft)
        return result
    catalog = product_map(db, draft.shop_id, [i["product_id"] for i in draft.requested])
    quantities = {i["product_id"]: i["quantity"] for i in draft.proposed or draft.requested}
    current, changed, enough = [], False, True
    for original in draft.requested:
        pid = original["product_id"]
        product = catalog.get(pid)
        qty = Decimal(str(quantities.get(pid, 0)))
        stock = max(0, product.quantity or 0) if product else 0
        line = snapshot(product, qty) if product else {
            **original, "quantity": float(qty), "price": None, "subtotal": 0}
        if qty:
            if not product or Decimal(str(stock)) < qty or qty % quantity_step(product.unit):
                enough = False
            if draft.proposed and line not in draft.proposed:
                changed = True
        if user.role == SELLER:
            line["stock"] = stock
        current.append(line)
    result.update(current=current, current_total=total(current), changed=changed, enough=enough)
    return result


@router.post("/drafts", status_code=201)
def create(data: RequestBasket, db: DB, user: Buyer):
    config = channel(db, data.shop_id)
    now = now_utc()
    pickup = data.pickup_at.astimezone(timezone.utc).replace(tzinfo=None, microsecond=0)
    if not now < pickup <= now + timedelta(days=7):
        raise HTTPException(422, "Choose a future pickup time within seven days.")
    requested = quote(db, data.shop_id, data.items)
    token = token_urlsafe(32)
    draft = Draft(shop_id=data.shop_id, account_id=user.id, request_hash=digest(token),
                  pickup_at=pickup, created_at=now, expires_at=min(pickup, now+timedelta(hours=24)),
                  requested=requested)
    db.add(draft)
    db.flush()
    result = {**overview(draft), "share": basket_message(draft, token, config.number)}
    db.commit()
    return result


@router.post("/resolve")
def resolve(link: Link, db: DB, user: Identity):
    # The web client reads the fragment and sends it only in an authenticated POST body.
    key = digest(link.token)
    draft = db.scalar(select(Draft).where(or_(Draft.request_hash == key, Draft.review_hash == key)))
    authorize(db, user, draft)
    live(draft)
    return details(db, user, draft)


@router.get("/drafts")
def inbox(db: DB, user: Identity, shop_id: int | None = None, offset: int = Query(0, ge=0),
          limit: int = Query(20, ge=1, le=50), closed: bool = False):
    query = select(Draft)
    if user.role == CUSTOMER:
        query = query.where(Draft.account_id == user.id)
    else:
        if not shop_id:
            raise HTTPException(422, "Choose a shop.")
        seller(db, user, shop_id)
        query = query.where(Draft.shop_id == shop_id)
    active = Draft.status.in_(OPEN) & (Draft.expires_at > now_utc())
    rows = db.scalars(query.where(~active if closed else active)
                      .order_by(Draft.created_at.desc(), Draft.id).offset(offset).limit(limit)).all()
    names = {a.id: a.full_name for a in db.scalars(select(Account).where(
        Account.id.in_({r.account_id for r in rows})))} if user.role == SELLER else {}
    shops = dict(db.execute(select(Shop.id, Shop.name).where(Shop.id.in_({r.shop_id for r in rows}))).all())
    return [{**overview(row), "shop_name": shops[row.shop_id], "customer_name": names.get(row.account_id)}
            for row in rows]


@router.get("/drafts/{draft_id}")
def read(draft_id: UUID, db: DB, user: Identity):
    return details(db, user, get_draft(db, user, draft_id))


@router.post("/drafts/{draft_id}/review")
def review(draft_id: UUID, data: Revision, db: DB, user: Identity):
    draft = get_draft(db, user, draft_id, True)
    seller(db, user, draft.shop_id)
    live(draft)
    if draft.status not in OPEN or draft.version != data.version:
        raise HTTPException(409, "The basket changed. Refresh before reviewing.")
    if (data.action == "revise") != (data.items is not None):
        raise HTTPException(422, "Only a revision takes a replacement list.")
    proposed = None
    action = {"accept": "accepted", "revise": "revision_requested", "reject": "rejected"}[data.action]
    if data.action != "reject":
        channel(db, draft.shop_id)
        maximum = {i["product_id"]: Decimal(str(i["quantity"])) for i in draft.requested}
        items = data.items or [Line(product_id=pid, quantity=qty) for pid, qty in maximum.items()]
        if any(item.quantity > maximum.get(item.product_id, 0) for item in items):
            raise HTTPException(422, "Only reduce or remove requested products.")
        proposed = quote(db, draft.shop_id, items)
    result = db.execute(update(Draft).where(
        Draft.id == draft.id, Draft.version == data.version, Draft.status.in_(OPEN), Draft.expires_at > now_utc()
    ).values(status=action, proposed=proposed, version=data.version+1, review_hash=None)
        .execution_options(synchronize_session=False))
    if result.rowcount != 1:
        raise HTTPException(409, "The basket changed. Refresh and try again.")
    db.refresh(draft)
    response = details(db, user, draft)
    db.commit()
    return response


@router.post("/drafts/{draft_id}/share")
def share(draft_id: UUID, db: DB, user: Identity):
    draft = get_draft(db, user, draft_id, True)
    live(draft)
    token = token_urlsafe(32)
    seller_sharing = user.role == SELLER
    if seller_sharing and draft.status not in ("accepted", "revision_requested"):
        raise HTTPException(409, "Review the basket before sharing a confirmation link.")
    if not seller_sharing and draft.status != "pending":
        raise HTTPException(409, "This basket was already reviewed.")
    config = channel(db, draft.shop_id)
    message = basket_message(draft, token, "" if seller_sharing else config.number)
    field = "review_hash" if seller_sharing else "request_hash"
    result = db.execute(update(Draft).where(Draft.id == draft.id, Draft.version == draft.version)
                        .values({field: digest(token)}))
    if result.rowcount != 1:
        raise HTTPException(409, "Refresh this basket before sharing.")
    db.commit()
    return message


@router.post("/drafts/{draft_id}/confirm")
def confirm(draft_id: UUID, data: Confirmation, db: DB, user: Buyer):
    draft = get_draft(db, user, draft_id, True)
    if draft.confirmed_order_id:
        return receipt(db, draft)
    live(draft)
    if data.payment_mode == "online" and not data.payment_phone:
        raise HTTPException(422, "An Indian mobile number is required for online payment.")
    # The conditional claim also serializes SQLite writers, where FOR UPDATE is ignored.
    claimed = db.execute(update(Draft).where(
        Draft.id == draft.id, Draft.account_id == user.id, Draft.version == data.version,
        Draft.status.in_(("accepted", "revision_requested")), Draft.expires_at > now_utc(),
        Draft.confirmed_order_id.is_(None),
    ).values(status="confirmed").execution_options(synchronize_session=False))
    if claimed.rowcount != 1:
        db.refresh(draft)
        if draft.confirmed_order_id:
            return receipt(db, draft)
        raise HTTPException(409, "Refresh and review the shop’s latest offer before confirming.")
    db.refresh(draft)
    channel(db, draft.shop_id)
    payload = PlaceOrder(request_id=draft_id, items=[CartLine.model_validate(i) for i in draft.proposed],
                         payment_mode=data.payment_mode, payment_phone=data.payment_phone)
    order = checkout(db, user, draft.shop_id, payload, draft)
    draft.confirmed_order_id = order["id"]
    db.commit()
    return order


@router.get("/orders/{order_id}/message")
def notification(order_id: UUID, db: DB, user: Identity):
    order = db.get(PickupOrder, str(order_id))
    if not order or order.source != "whatsapp":
        raise HTTPException(404, "WhatsApp order not found.")
    seller(db, user, order.shop_id)
    return order_message(order)
