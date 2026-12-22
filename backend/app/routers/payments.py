import json
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from ..access import CUSTOMER, SELLER, SessionIdentity, require_admin, require_customer, require_shop_access, require_staff
from ..database import SessionLocal, get_db
from ..models.entities import PickupOrder
from ..models.identity import Account, CustomerOrder, ShopCustomer
from ..models.payments import NativePayment, PickupPayment, ShopPaymentAccount
from ..services import cashfree
from ..services.pickup_payments import checkout, native_session, order_items, payment_link_id, reconcile, utc
from ..config import settings
from .storefront import order_dict

router = APIRouter(prefix="/api/v1")


class VendorAccount(BaseModel):
    vendor_id: str = Field(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$")


@router.get("/shops/{shop_id}/payment-account")
def payment_account(shop_id: int, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    vendor = db.get(ShopPaymentAccount, shop_id)
    return {"online_payments": bool(vendor and cashfree.configured()),
            "vendor_id": vendor.vendor_id if vendor else None}


@router.put("/platform/shops/{shop_id}/payment-account")
def link_payment_account(shop_id: int, payload: VendorAccount,
                         db: Session = Depends(get_db), account: Account = Depends(require_admin)):
    require_shop_access(db, account, shop_id)
    if not cashfree.vendor_active(payload.vendor_id):
        raise HTTPException(422, "Activate this vendor in Cashfree before assigning it to a shop.")
    vendor = db.get(ShopPaymentAccount, shop_id)
    if vendor is None:
        db.add(ShopPaymentAccount(shop_id=shop_id, vendor_id=payload.vendor_id))
    else:
        vendor.vendor_id = payload.vendor_id
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "That vendor is assigned to another shop.") from None
    return {"online_payments": True, "vendor_id": payload.vendor_id}


def find_order(db: Session, order_id: UUID, account: Account):
    query = select(PickupOrder).where(PickupOrder.id == str(order_id))
    if account.role == CUSTOMER:
        query = (query.join(CustomerOrder, CustomerOrder.order_id == PickupOrder.id)
                 .join(ShopCustomer, (ShopCustomer.customer_id == CustomerOrder.customer_id)
                       & (ShopCustomer.shop_id == PickupOrder.shop_id))
                 .where(ShopCustomer.account_id == account.id))
    order = db.scalar(query.with_for_update(of=PickupOrder))
    if order is None:
        raise HTTPException(404, "Order not found.")
    if account.role == SELLER:
        require_shop_access(db, account, order.shop_id)
    payment = db.get(PickupPayment, order.id)
    if payment is None:
        raise HTTPException(404, "This order has no online payment.")
    return order, payment


@router.post("/payments/orders/{order_id}/checkout")
def open_checkout(order_id: UUID, response: Response, db: Session = Depends(get_db),
                  account: Account = Depends(require_customer)):
    order, payment = find_order(db, order_id, account)
    if db.get(NativePayment, order.id):
        raise HTTPException(409, "Use the existing native payment session for this order.")
    if (payment.status == "pending" and not payment.checkout_url
            and utc(payment.expires_at) > datetime.now(timezone.utc)):
        if not cashfree.vendor_active(payment.vendor_id):
            raise HTTPException(409, "This shop's Cashfree account is not accepting online payments.")
        if not payment.checkout_started:
            # Retain the marker even when the provider call times out.
            payment.checkout_started = True
            db.commit()
            order, payment = find_order(db, order_id, account)
    url = checkout(db, order, payment)
    if url is None and payment.status == "pending":
        reconcile(db, order, payment)
    result = {"checkout_url": url, "order": order_dict(order, order_items(db, order), payment)}
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return result

@router.post("/payments/orders/{order_id}/native-session")
def open_native_session(order_id: UUID, response: Response, db: Session = Depends(get_db),
                        account: Account = Depends(require_customer)):
    order, payment = find_order(db, order_id, account)
    native = db.get(NativePayment, order.id)
    if payment.status != "pending":
        return {"session": None, "order": order_dict(order, order_items(db, order), payment)}
    if native is None:
        if payment.checkout_started or payment.checkout_url or payment.provider_link_id:
            raise HTTPException(409, "This order already uses a payment link. Continue that payment.")
        if utc(payment.expires_at) <= datetime.now(timezone.utc):
            reconcile(db, order, payment)
            db.commit()
            return {"session": None, "order": order_dict(order, order_items(db, order), payment)}
        if not cashfree.vendor_active(payment.vendor_id):
            raise HTTPException(409, "This shop's Cashfree account is not accepting online payments.")
        native = NativePayment(order_id=order.id, provider_order_id=f"vn_{order.id}")
        payment.checkout_started = True
        db.add(native)
        db.commit()
        order, payment = find_order(db, order_id, account)
        native = db.get(NativePayment, order.id)
    if utc(payment.expires_at) <= datetime.now(timezone.utc):
        reconcile(db, order, payment)
        db.commit()
        return {"session": None, "order": order_dict(order, order_items(db, order), payment)}
    session = native_session(db, order, payment, native)
    result = {"session": session, "provider_order_id": native.provider_order_id,
              "environment": settings.cashfree_mode, "order": order_dict(order, order_items(db, order), payment)}
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("/payments/orders/{order_id}/{action}")
def check_payment(order_id: UUID, action: str, identity: SessionIdentity, db: Session = Depends(get_db)):
    if action not in {"refresh", "cancel"}:
        raise HTTPException(404, "Payment action not found.")
    account, session = identity
    if session.channel != "mobile" or account.role not in {CUSTOMER, SELLER}:
        raise HTTPException(403, "Use your mobile account to manage this payment.")
    order, payment = find_order(db, order_id, account)
    reconcile(db, order, payment, cancel=action == "cancel")
    result = order_dict(order, order_items(db, order), payment)
    db.commit()
    if action == "cancel" and result["payment_status"] not in {"cancelled", "expired"}:
        detail = ("This order is already paid. Contact platform support about a refund."
                  if result["payment_status"] == "paid"
                  else "The provider has not confirmed cancellation yet. Refresh the payment status shortly.")
        raise HTTPException(409, detail)
    return result


def process_link_event(order_id: str):
    with SessionLocal() as db:
        order = db.scalar(select(PickupOrder).where(PickupOrder.id == order_id).with_for_update())
        payment = db.get(PickupPayment, order_id) if order else None
        if payment:
            reconcile(db, order, payment)
            db.commit()


@router.post("/payments/cashfree/webhook", status_code=204)
async def cashfree_webhook(request: Request):
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > 64 * 1024:
            raise HTTPException(413, "Webhook payload is too large.")
    if not cashfree.valid_webhook(bytes(body), request.headers.get("x-webhook-timestamp", ""),
                                 request.headers.get("x-webhook-signature", "")):
        raise HTTPException(401, "Invalid webhook signature.")
    try:
        event = json.loads(body)
        data = event["data"]
        reference = data.get("link_id") or data.get("order", {}).get("order_id")
        if not isinstance(reference, str) or not reference.startswith(("vp_", "vn_")):
            return Response(status_code=204)
        order_id = str(UUID(reference[3:]))
    except (KeyError, ValueError, TypeError, AttributeError):
        return Response(status_code=204)
    if reference in (payment_link_id(order_id), f"vn_{order_id}"):
        await run_in_threadpool(process_link_event, order_id)
    return Response(status_code=204)
