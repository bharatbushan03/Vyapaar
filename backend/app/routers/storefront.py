from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from secrets import randbits
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..access import require_customer, require_seller, require_shop_access, require_staff
from ..database import get_db
from ..models.entities import Customer, PickupItem, PickupLanguage, PickupOrder, Product, ProductPhoto, Shop, Transaction
from ..services.gnani import Language
from ..services import object_storage
from ..models.identity import Account, CustomerOrder, PickupLocation, ShopCustomer, ShopSettings
from ..models.payments import PickupPayment, ShopPaymentAccount
from ..models.whatsapp import WhatsAppChannel, WhatsAppOrderDraft
from ..services import cashfree
from ..services.pickup_payments import PAYMENT_WINDOW, order_items, release_stock
from .tenants import coordinates, visibility

PENNY = Decimal("0.01")
MAX_PRICE = 99_999_999.99
storefront = APIRouter(prefix="/api/v1/storefront")
fulfillment = APIRouter(prefix="/api/v1")


class CartLine(BaseModel):
    product_id: int = Field(gt=0)
    quantity: Decimal = Field(gt=0, le=99, max_digits=5, decimal_places=3, allow_inf_nan=False)


class PlaceOrder(BaseModel):
    request_id: UUID
    voice_language: Language | None = None
    items: list[CartLine] = Field(min_length=1, max_length=25)
    payment_mode: Literal["pickup", "online"] = "pickup"
    payment_phone: str | None = Field(default=None, pattern=r"^[6-9][0-9]{9}$")

    @model_validator(mode="after")
    def unique_products(self):
        if len({line.product_id for line in self.items}) != len(self.items):
            raise ValueError("Send one cart line per product.")
        if self.payment_mode == "online" and not self.payment_phone:
            raise ValueError("Enter a 10-digit Indian mobile number for online payment.")
        return self


class StatusChange(BaseModel):
    status: Literal["ready", "completed", "cancelled"]
    payment_method: Literal["cash", "upi", "card"] | None = None


def public_shops():
    return select(Shop).outerjoin(ShopSettings, ShopSettings.shop_id == Shop.id).where(visibility())


def public_shop(db: Session, shop_id: int):
    if db.scalar(public_shops().where(Shop.id == shop_id)) is None:
        raise HTTPException(404, "Storefront not found.")


def catalog_products(shop_id: int | None = None):
    query = select(Product).where(
        Product.status == "active",
        Product.verified.is_(True),
        Product.price.between(0, MAX_PRICE),
        or_(Product.expiry_date.is_(None), Product.expiry_date >= date.today()),
    )
    return query.where(Product.shop_id == shop_id) if shop_id is not None else query


def order_dict(order: PickupOrder, items: list[PickupItem], payment: PickupPayment | None = None):
    return {
        "id": order.id,
        "code": order.id[:12].upper(),
        "shop_id": order.shop_id,
        "source": order.source or "app",
        "pickup_at": order.pickup_at.isoformat() + "Z" if order.pickup_at else None,
        "customer_name": order.customer_name,
        "voice_language": order.voice.locale if order.voice else None,
        "status": order.status,
        "payment_mode": "online" if payment else "pickup",
        "payment_status": payment.status if payment else "at_pickup",
        "total": float(order.total),
        "created_at": order.created_at.isoformat(),
        "items": [{"product_id": item.product_id, "name": item.name, "quantity": float(item.quantity),
                   "unit_price": float(item.unit_price)} for item in items],
    }


@storefront.get("/shops")
def list_storefronts(db: Session = Depends(get_db)):
    shops = db.execute(public_shops().add_columns(PickupLocation)
                       .outerjoin(PickupLocation, PickupLocation.shop_id == Shop.id)
                       .order_by(Shop.name, Shop.id)).all()
    online_ids = set(db.scalars(select(ShopPaymentAccount.shop_id)).all()) if cashfree.configured() else set()
    whatsapp_ids = set(db.scalars(select(WhatsAppChannel.shop_id).where(WhatsAppChannel.enabled.is_(True))))
    return [{"id": shop.id, "name": shop.name, "city": shop.city, "slug": shop.slug,
             "online_payments": shop.id in online_ids,
             "whatsapp_enabled": shop.id in whatsapp_ids,
             **coordinates(pin)} for shop, pin in shops]


@storefront.get("/shops/by-slug/{slug}")
def get_storefront_by_slug(slug: str, db: Session = Depends(get_db)):
    shop = db.scalar(public_shops().where(Shop.slug == slug))
    if shop is None:
        raise HTTPException(404, "Storefront not found.")
    whatsapp_enabled = db.scalar(select(WhatsAppChannel.shop_id).where(
        WhatsAppChannel.shop_id == shop.id, WhatsAppChannel.enabled.is_(True)
    ).limit(1)) is not None
    return {"id": shop.id, "name": shop.name, "city": shop.city, "slug": shop.slug,
            "category": shop.category, "description": shop.description,
            "address": shop.address, "state": shop.state, "pin_code": shop.pin_code,
            "phone": shop.phone, "whatsapp_number": shop.whatsapp_number,
            "theme": shop.theme, "whatsapp_enabled": whatsapp_enabled}


@storefront.get("/shops/{shop_id}/products")
def list_catalog(shop_id: int, db: Session = Depends(get_db)):
    public_shop(db, shop_id)
    products = db.scalars(catalog_products(shop_id).order_by(Product.category, Product.name)).all()
    photos = dict(db.execute(select(ProductPhoto.product_id, ProductPhoto.object_key).where(
        ProductPhoto.product_id.in_([product.id for product in products]))).all())
    return [catalog_item(product, photos.get(product.id)) for product in products]


def catalog_item(product: Product, photo: str | None = None):
    return {
        "id": product.id, "name": product.name, "brand": product.brand, "category": product.category,
        "unit": product.unit, "price": float(Decimal(str(product.price)).quantize(PENNY, rounding=ROUND_HALF_UP)),
        "image_url": object_storage.public_url(photo),
        "available": (product.quantity or 0) >= quantity_step(product.unit),
    }


def quantity_step(unit: str):
    return Decimal("0.25") if unit.strip().lower() in {"kg", "l", "litre", "liter", "ltr"} else Decimal("1")


@storefront.post("/shops/{shop_id}/orders", status_code=201)
def place_order(
    shop_id: int, payload: PlaceOrder, db: Session = Depends(get_db), account: Account = Depends(require_customer),
):
    result = checkout(db, account, shop_id, payload)
    db.commit()
    return result


def checkout(db: Session, account: Account, shop_id: int, payload: PlaceOrder,
             draft: WhatsAppOrderDraft | None = None):
    """Caller owns the commit so a draft, reservation and receipt are one transaction."""
    public_shop(db, shop_id)
    # Serialize first-customer creation and retried checkouts from the same account.
    db.execute(select(Account.id).where(Account.id == account.id).with_for_update())
    account_id = account.id
    # Ordinary clients can only submit UUIDs, so cannot preempt a draft's checkout key.
    key = "wa:" + UUID(draft.id).hex if draft else str(payload.request_id)
    quoted = {line["product_id"]: line for line in draft.proposed} if draft else {}
    existing_order = select(PickupOrder).where(PickupOrder.shop_id == shop_id, PickupOrder.request_id == key)
    order = PickupOrder(shop_id=shop_id, request_id=key, customer_name=account.full_name, total=Decimal("0.00"))
    if draft:
        order.source = "whatsapp"
        order.pickup_at = draft.pickup_at
    if payload.voice_language:
        order.voice = PickupLanguage(locale=payload.voice_language)
    db.add(order)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        if draft:
            raise HTTPException(409, "Refresh the request to check its confirmation.") from None
        order = db.scalar(existing_order)
        if order is None:
            raise
        owner = db.get(CustomerOrder, order.id)
        membership = db.get(ShopCustomer, (account_id, shop_id))
        if owner is None or membership is None or membership.customer_id != owner.customer_id:
            raise HTTPException(409, "This checkout identifier is already in use.")
        items = order_items(db, order)
        if {
            item.product_id: item.quantity for item in items
        } != {line.product_id: line.quantity for line in payload.items}:
            raise HTTPException(409, "This checkout was already submitted with different details.")
        payment = db.get(PickupPayment, order.id)
        if bool(payment) != (payload.payment_mode == "online"):
            raise HTTPException(409, "This checkout was already submitted with a different payment method.")
        return order_dict(order, items, payment)

    items = []
    for line in sorted(payload.items, key=lambda line: line.product_id):
        product = db.scalar(catalog_products(shop_id).where(Product.id == line.product_id).with_for_update())
        if product is None:
            raise HTTPException(409, "A product in your basket is no longer available.")
        price = Decimal(str(product.price)).quantize(PENNY, rounding=ROUND_HALF_UP)
        if draft:
            quote = quoted[product.id]
            if (price != Decimal(str(quote["price"])) or product.unit != quote["unit"]
                    or product.name != quote["name"] or line.quantity != Decimal(str(quote["quantity"]))):
                raise HTTPException(409, "Product or price changed. Ask the shop to review the basket again.")
        step = quantity_step(product.unit)
        bulk = step < 1
        if line.quantity % step:
            raise HTTPException(422, f"{product.name} must be ordered in increments of {step} {product.unit}.")
        reserved = db.execute(update(Product).where(
            Product.id == product.id, Product.shop_id == shop_id, Product.quantity >= line.quantity,
        ).values(quantity=Product.quantity - float(line.quantity)))
        if reserved.rowcount != 1:
            raise HTTPException(409, f"Only limited stock of {product.name} is available. Reduce its quantity and try again.")
        line_total = (price * line.quantity).quantize(PENNY, rounding=ROUND_HALF_UP)
        if line_total > Decimal(str(MAX_PRICE)):
            raise HTTPException(422, "An order line exceeds the supported amount.")
        order.total += line_total
        items.append(PickupItem(order_id=order.id, product_id=product.id, name=f"{product.name} ({product.unit})" if bulk else product.name,
                                quantity=line.quantity, unit_price=price))
    if order.total >= Decimal("10000000000"):
        raise HTTPException(422, "The order exceeds the supported total.")
    payment = None
    if payload.payment_mode == "online":
        vendor = db.get(ShopPaymentAccount, shop_id) if cashfree.configured() else None
        if vendor is None:
            raise HTTPException(409, "Online payments are unavailable for this shop.")
        if order.total < Decimal("1.00"):
            raise HTTPException(422, "Online payment requires a total of at least ₹1.")
        order.status = "awaiting_payment"
        payment = PickupPayment(order_id=order.id, vendor_id=vendor.vendor_id, phone=payload.payment_phone,
                                status="pending", expires_at=datetime.now(timezone.utc) + PAYMENT_WINDOW)
        db.add(payment)
    membership = db.get(ShopCustomer, (account_id, shop_id))
    if membership is None:
        customer = new_customer(db, shop_id, account.full_name, account.email)
        membership = ShopCustomer(account_id=account_id, shop_id=shop_id, customer_id=customer.id)
        db.add(membership)
    db.add(CustomerOrder(order_id=order.id, customer_id=membership.customer_id))
    db.add_all(items)
    return order_dict(order, items, payment)


def allocated_id():
    # The existing ledger uses explicit BIGINT identifiers. Keep IDs exact in JSON clients.
    return (1 << 51) + randbits(51)


def new_customer(db: Session, shop_id: int, name: str, email: str):
    customer = Customer(id=allocated_id(), shop_id=shop_id, full_name=name, email=email,
                        phone=None, created_at=datetime.now(timezone.utc))
    db.add(customer)
    db.flush()
    return customer


@storefront.get("/me/orders")
def my_orders(limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
              db: Session = Depends(get_db), account: Account = Depends(require_customer)):
    return serialize_orders(db, customer_orders(account.id), limit, offset)


@storefront.get("/me/orders/{order_id}")
def my_receipt(order_id: UUID, db: Session = Depends(get_db), account: Account = Depends(require_customer)):
    orders = serialize_orders(db, customer_orders(account.id).where(PickupOrder.id == str(order_id)))
    if not orders:
        raise HTTPException(404, "Order not found.")
    return orders[0]


def customer_orders(account_id: int):
    return (select(PickupOrder)
             .join(CustomerOrder, CustomerOrder.order_id == PickupOrder.id)
             .join(ShopCustomer, (ShopCustomer.customer_id == CustomerOrder.customer_id)
                   & (ShopCustomer.shop_id == PickupOrder.shop_id))
             .where(ShopCustomer.account_id == account_id))


@fulfillment.get("/orders")
def list_orders(
    shop_id: int = 1, limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
    status: Literal["active", "awaiting_payment", "placed", "ready", "completed", "cancelled"] | None = None,
    db: Session = Depends(get_db), account: Account = Depends(require_staff),
):
    require_shop_access(db, account, shop_id)
    query = select(PickupOrder).where(PickupOrder.shop_id == shop_id)
    if status == "active":
        query = query.where(PickupOrder.status.in_(("awaiting_payment", "placed", "ready")))
    elif status:
        query = query.where(PickupOrder.status == status)
    return serialize_orders(db, query, limit, offset)


def serialize_orders(db: Session, query, limit: int = 100, offset: int = 0):
    orders = db.scalars(query.order_by(PickupOrder.created_at.desc(), PickupOrder.id.desc())
                        .offset(offset).limit(limit)).all()
    items = db.scalars(select(PickupItem).where(PickupItem.order_id.in_([order.id for order in orders]))
                       .order_by(PickupItem.id)).all()
    payments = {payment.order_id: payment for payment in db.scalars(select(PickupPayment)
                .where(PickupPayment.order_id.in_([order.id for order in orders])))}
    grouped = {}
    for item in items:
        grouped.setdefault(item.order_id, []).append(item)
    return [order_dict(order, grouped.get(order.id, []), payments.get(order.id)) for order in orders]


@fulfillment.patch("/orders/{order_id}/status")
def update_order(order_id: UUID, payload: StatusChange, shop_id: int = 1, db: Session = Depends(get_db),
                 account: Account = Depends(require_seller)):
    require_shop_access(db, account, shop_id)
    order = db.scalar(select(PickupOrder).where(
        PickupOrder.id == str(order_id), PickupOrder.shop_id == shop_id,
    ).with_for_update())
    if order is None:
        raise HTTPException(404, "Order not found.")
    items = order_items(db, order)
    payment = db.get(PickupPayment, order.id)
    if order.status == payload.status:
        return order_dict(order, items, payment)
    if payment and payment.status != "paid":
        raise HTTPException(409, "Check the online payment before fulfilling this order.")
    if payment and payload.status == "cancelled":
        raise HTTPException(409, "This order is paid online. Contact platform support about a refund.")
    transitions = {"placed": {"ready", "cancelled"}, "ready": {"completed", "cancelled"}}
    if payload.status not in transitions.get(order.status, set()):
        raise HTTPException(409, "This order can no longer move to that status.")
    payment_method = "cashfree" if payment else payload.payment_method
    if payload.status == "completed" and payment_method is None:
        raise HTTPException(422, "Select the payment method used at pickup.")
    result = db.execute(update(PickupOrder).where(
        PickupOrder.id == order.id, PickupOrder.status == order.status,
    ).values(status=payload.status))
    if result.rowcount != 1:
        raise HTTPException(409, "The order changed. Refresh and try again.")
    if payload.status == "cancelled":
        release_stock(db, order, items)
    elif payload.status == "completed":
        owner = db.get(CustomerOrder, order.id)
        customer_id = owner.customer_id if owner else new_customer(
            db, shop_id, order.customer_name, f"pickup-{order.id}@example.invalid",
        ).id
        purchased_at = datetime.now(timezone.utc)
        for item in items:
            db.add(Transaction(
                id=allocated_id(), shop_id=shop_id, customer_id=customer_id, product_id=item.product_id,
                transaction_ref=f"PU-{order.id}-{item.id}", quantity=item.quantity, unit_price=item.unit_price,
                total_amount=(item.unit_price * item.quantity).quantize(PENNY, rounding=ROUND_HALF_UP), payment_method=payment_method,
                status="completed", purchased_at=purchased_at,
            ))
    response = order_dict(order, items, payment)
    db.commit()
    return response
