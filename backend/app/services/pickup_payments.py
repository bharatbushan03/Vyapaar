from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
import logging
from urllib.parse import quote
from uuid import NAMESPACE_URL, uuid5

from fastapi import HTTPException
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from ..config import settings
from ..database import SessionLocal
from ..models.entities import PickupItem, PickupOrder, Product
from ..models.payments import NativePayment, PickupPayment
from . import cashfree

logger = logging.getLogger(__name__)
PAYMENT_WINDOW = timedelta(minutes=30)


def utc(value: datetime):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def payment_link_id(order_id: str):
    return f"vp_{order_id}"


def order_items(db: Session, order: PickupOrder):
    return db.scalars(select(PickupItem).where(PickupItem.order_id == order.id).order_by(PickupItem.id)).all()


def release_stock(db: Session, order: PickupOrder, items: list[PickupItem]):
    for item in sorted(items, key=lambda item: item.product_id):
        db.execute(update(Product).where(
            Product.id == item.product_id, Product.shop_id == order.shop_id,
        ).values(quantity=func.coalesce(Product.quantity, 0) + float(item.quantity)))


def amount_field(data, name: str):
    try:
        return Decimal(str(data[name]))
    except (KeyError, TypeError, InvalidOperation):
        raise HTTPException(502, "The payment provider returned an incomplete amount.") from None


def validate_link(order: PickupOrder, payment: PickupPayment, link: dict):
    if (not isinstance(link, dict) or link.get("link_id") != payment_link_id(order.id)
            or link.get("link_currency") != "INR" or amount_field(link, "link_amount") != order.total):
        raise HTTPException(502, "The provider's payment details do not match the order.")
    provider_id = str(link.get("cf_link_id") or "")
    if not provider_id or (payment.provider_link_id and payment.provider_link_id != provider_id):
        raise HTTPException(502, "The provider's payment reference does not match the order.")
    payment.provider_link_id = provider_id


def validate_split(order: PickupOrder, payment: PickupPayment, link: dict):
    splits = link.get("order_splits")
    if (not isinstance(splits, list) or len(splits) != 1 or not isinstance(splits[0], dict)
            or (splits[0].get("vendor_id") or splits[0].get("vendor")) != payment.vendor_id
            or amount_field(splits[0], "amount") != order.total):
        raise HTTPException(502, "The provider did not confirm the shop's settlement instructions.")


def checkout(db: Session, order: PickupOrder, payment: PickupPayment):
    if payment.status != "pending" or utc(payment.expires_at) <= datetime.now(timezone.utc):
        return None
    if payment.checkout_url:
        return payment.checkout_url
    link_id = payment_link_id(order.id)
    amount = float(order.total)
    body = {
        "link_id": link_id, "link_amount": amount, "link_currency": "INR",
        "link_purpose": f"Vyapaar pickup {order.id[:12].upper()}",
        "link_partial_payments": False, "link_auto_reminders": False,
        "link_expiry_time": utc(payment.expires_at).isoformat(),
        "customer_details": {"customer_phone": payment.phone, "customer_name": order.customer_name},
        "link_notify": {"send_sms": False, "send_email": False, "send_whatsapp": False},
        "order_splits": [{"vendor_id": payment.vendor_id, "amount": amount}],
    }
    if settings.cashfree_webhook_url:
        body["link_meta"] = {"notify_url": settings.cashfree_webhook_url}

    link = cashfree.request("POST", "/links", body, key=order.id, conflict_ok=True)
    if link is None:
        link = cashfree.request("GET", cashfree.link_path(link_id))
    validate_link(order, payment, link)
    validate_split(order, payment, link)

    if link.get("link_status") != "ACTIVE":
        apply_link_status(db, order, payment, link)
        return None
    payment.checkout_url = cashfree.checkout_url(link.get("link_url"))
    payment.phone = None
    return payment.checkout_url


def has_unresolved_attempt(link_id: str):
    orders = cashfree.request("GET", cashfree.link_path(link_id) + "/orders?status=ALL")
    if not isinstance(orders, list):
        raise HTTPException(502, "The payment provider could not confirm that the link has closed.")
    for attempt in orders:
        status = attempt.get("order_status")
        if status == "PAID":
            return True
        attempt_id = attempt.get("order_id")
        if not attempt_id:
            return True
        payments = cashfree.request("GET", f"/orders/{quote(attempt_id, safe='')}/payments")
        if not isinstance(payments, list) or any(
            entry.get("payment_status") not in {"FAILED", "USER_DROPPED", "CANCELLED", "VOID"}
            for entry in payments
        ):
            return True
    return False


def finish_payment(db: Session, order: PickupOrder, payment: PickupPayment, status: str):
    result = db.execute(update(PickupPayment).where(
        PickupPayment.order_id == order.id, PickupPayment.status == "pending",
    ).values(status=status, phone=None, checkout_url=None))
    if result.rowcount != 1:
        db.refresh(payment)
        db.refresh(order)
        return
    order.status = "placed" if status == "paid" else "cancelled"
    if status != "paid":
        release_stock(db, order, order_items(db, order))

def validate_native(order: PickupOrder, payment: PickupPayment, native: NativePayment, details: dict):
    if (not isinstance(details, dict) or details.get("order_id") != native.provider_order_id
            or details.get("order_currency") != "INR" or amount_field(details, "order_amount") != order.total):
        raise HTTPException(502, "The provider's payment details do not match the order.")
    provider_id = str(details.get("cf_order_id") or "")
    if not provider_id or (native.provider_id and native.provider_id != provider_id):
        raise HTTPException(502, "The provider's order reference does not match.")
    validate_split(order, payment, details)
    native.provider_id = provider_id

def native_session(db: Session, order: PickupOrder, payment: PickupPayment, native: NativePayment):
    path = f"/orders/{quote(native.provider_order_id, safe='')}"
    details = cashfree.request("GET", path, missing_ok=True)
    if details is None:
        body = {
            "order_id": native.provider_order_id, "order_amount": float(order.total), "order_currency": "INR",
            "order_expiry_time": utc(payment.expires_at).isoformat(),
            "customer_details": {"customer_id": f"vy_{order.id}", "customer_phone": payment.phone,
                                 "customer_name": order.customer_name},
            "order_splits": [{"vendor_id": payment.vendor_id, "amount": float(order.total)}],
        }
        if settings.cashfree_webhook_url:
            body["order_meta"] = {"notify_url": settings.cashfree_webhook_url}
        details = cashfree.request("POST", "/orders", body, key=order.id, conflict_ok=True)
        if details is None:
            details = cashfree.request("GET", path)
    validate_native(order, payment, native, details)
    if details.get("order_status") != "ACTIVE":
        reconcile_native(db, order, payment, native, details)
        return None
    session = details.get("payment_session_id")
    if not isinstance(session, str) or not session:
        raise HTTPException(502, "The provider did not return a payment session.")
    return session

def reconcile_native(db: Session, order: PickupOrder, payment: PickupPayment, native: NativePayment, details=None):
    path = f"/orders/{quote(native.provider_order_id, safe='')}"
    details = details or cashfree.request("GET", path, missing_ok=True)
    if details is None:
        # A timed-out creation can still complete at the provider. Wait beyond
        # expiry before treating a missing order as having never been created.
        if datetime.now(timezone.utc) >= utc(payment.expires_at) + timedelta(minutes=5):
            finish_payment(db, order, payment, "expired")
        return
    validate_native(order, payment, native, details)
    status = details.get("order_status")
    attempts = cashfree.request("GET", path + "/payments")
    if not isinstance(attempts, list):
        raise HTTPException(502, "The provider could not confirm payment attempts.")
    successes = [p for p in attempts if p.get("payment_status") == "SUCCESS"]
    if status == "PAID":
        if len(successes) != 1:
            raise HTTPException(502, "The provider did not confirm a single successful payment.")
        success = successes[0]
        if (success.get("order_id") != native.provider_order_id
                or success.get("payment_currency") != "INR"
                or amount_field(success, "payment_amount") != order.total):
            raise HTTPException(502, "The provider payment does not match this order.")
        finish_payment(db, order, payment, "paid")
    elif status in {"EXPIRED", "TERMINATED"} and all(
        p.get("payment_status") in {"FAILED", "USER_DROPPED", "CANCELLED", "VOID"} for p in attempts
    ):
        finish_payment(db, order, payment, "expired" if status == "EXPIRED" else "cancelled")


def apply_link_status(db: Session, order: PickupOrder, payment: PickupPayment, link: dict):
    validate_link(order, payment, link)
    status = link.get("link_status")
    if status == "PAID":
        if payment.checkout_url is None:
            validate_split(order, payment, link)
        if amount_field(link, "link_amount_paid") != order.total:
            raise HTTPException(502, "The paid amount does not match this order.")
        finish_payment(db, order, payment, "paid")
    elif (status in {"CANCELLED", "EXPIRED"} and amount_field(link, "link_amount_paid") == 0
          and not has_unresolved_attempt(payment_link_id(order.id))):
        finish_payment(db, order, payment, status.lower())


def reconcile(db: Session, order: PickupOrder, payment: PickupPayment, *, cancel=False):
    if payment.status != "pending":
        return
    native = db.get(NativePayment, order.id)
    if native:
        if cancel:
            path = f"/orders/{quote(native.provider_order_id, safe='')}"
            details = cashfree.request("GET", path, missing_ok=True)
            if details is None:
                return
            validate_native(order, payment, native, details)
            if details.get("order_status") == "ACTIVE":
                cancel_key = str(uuid5(NAMESPACE_URL, f"vyapaar-native-cancel:{order.id}"))
                cashfree.request("PATCH", path, {"order_status":"TERMINATED"}, key=cancel_key)
        reconcile_native(db, order, payment, native)
        return
    now = datetime.now(timezone.utc)
    if not payment.checkout_started:
        if cancel or now >= utc(payment.expires_at):
            finish_payment(db, order, payment, "cancelled" if cancel else "expired")
        return
    path = cashfree.link_path(payment_link_id(order.id))
    link = cashfree.request("GET", path, missing_ok=payment.provider_link_id is None)
    if link is None:
        # After a timed-out create, allow time for a late provider response before releasing stock.
        if now >= utc(payment.expires_at) + timedelta(minutes=5):
            finish_payment(db, order, payment, "expired")
    else:
        if cancel and link.get("link_status") == "ACTIVE":
            validate_link(order, payment, link)
            cancel_key = str(uuid5(NAMESPACE_URL, f"vyapaar-cancel:{order.id}"))
            link = cashfree.request("POST", f"{path}/cancel", key=cancel_key, conflict_ok=True)
            if link is None:
                link = cashfree.request("GET", path)
        apply_link_status(db, order, payment, link)


def reconcile_pending():
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        order_ids = db.scalars(select(PickupPayment.order_id).where(
            PickupPayment.status == "pending",
            or_(PickupPayment.checkout_url.is_not(None), PickupPayment.expires_at <= now),
            or_(PickupPayment.checked_at.is_(None), PickupPayment.checked_at < now - timedelta(minutes=2)),
        ).order_by(PickupPayment.checked_at.asc().nulls_first()).limit(10)).all()
    for order_id in order_ids:
        with SessionLocal() as db:
            order = db.scalar(select(PickupOrder).where(PickupOrder.id == order_id)
                              .with_for_update(skip_locked=True))
            if order is None:
                continue
            payment = db.get(PickupPayment, order_id)
            if payment is None or payment.status != "pending":
                continue
            try:
                reconcile(db, order, payment)
                payment.checked_at = now
                db.commit()
            except HTTPException:
                db.rollback()
                db.execute(update(PickupPayment).where(PickupPayment.order_id == order_id)
                           .values(checked_at=now))
                db.commit()
                logger.warning("Payment reconciliation will retry for order %s", order_id)
