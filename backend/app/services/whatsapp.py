"""Manual WhatsApp sharing. No delivery callback or automatic message sending."""
from datetime import timedelta
from decimal import Decimal
import re
from urllib.parse import quote, urlsplit

import phonenumbers
from fastapi import HTTPException

from ..config import settings

INDIA_OFFSET = timedelta(hours=5, minutes=30)


def business_number(raw: str) -> str:
    if not re.fullmatch(r"\+[0-9 ().-]{7,32}", raw):
        raise ValueError("Include + and the international calling code.")
    try:
        parsed = phonenumbers.parse(raw, None)
        if phonenumbers.is_valid_number(parsed):
            return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
    except phonenumbers.NumberParseException:
        pass
    raise ValueError("Enter a valid international WhatsApp number.")


def web_origin():
    base = (settings.storefront_url or settings.dashboard_url).strip().rstrip("/")
    if not base and not settings.require_postgres:
        base = "http://localhost:3000"
    try:
        url = urlsplit(base)
        local = url.hostname in {"localhost", "127.0.0.1", "::1"} and url.scheme == "http"
        if (url.hostname and (url.scheme == "https" or local) and url.username is None
                and not url.path and not url.query and not url.fragment and "\\" not in base
                and not any(c.isspace() for c in base) and url.port != 0):
            return base
    except ValueError:
        pass
    raise HTTPException(503, "Configure the public storefront URL before using WhatsApp ordering.")


def storefront_url(shop_id: int):
    return f"{web_origin()}/store?shop={shop_id}"


def click_to_chat(text: str, number: str = ""):
    return {"message": text, "url": f"https://wa.me/{number.lstrip('+')}?text={quote(text, safe='')}"}


def pickup_time(utc):
    return (utc + INDIA_OFFSET).strftime("%d %b %Y, %I:%M %p IST")


def total(lines):
    return float(sum(Decimal(str(line["subtotal"])) for line in lines))


def basket_message(draft, token, number=""):
    to_shop = bool(number)
    role = "shop" if to_shop else "customer"
    link = f"{web_origin()}/store?review={role}#{token}"
    lines = draft.requested if to_shop else draft.proposed
    title = "Pickup request" if to_shop else (
        "Revised basket" if draft.status == "revision_requested" else "Please confirm your basket")
    parts = [f"Vyapaar · {title} #{draft.id[:8].upper()}", "Pickup: " + pickup_time(draft.pickup_at)]
    for item in lines:
        name = " ".join(item["name"].split())
        unit = " ".join(item["unit"].split())
        if item["quantity"] == 1 and unit == "pieces":
            unit = "piece"
        parts.append(f"{name} · {item['quantity']:g} {unit} × ₹{item['price']:.2f} = ₹{item['subtotal']:.2f}")
    parts += [f"Estimated total: ₹{total(lines):.2f}", "Stock is reserved only after customer confirmation.",
              "Review in Vyapaar:", link]
    return {**click_to_chat("\n".join(parts), number), "link": link}


def order_message(order):
    status = {"placed": "Order confirmed", "ready": "Ready for pickup", "completed": "Pickup completed",
              "cancelled": "Order cancelled", "awaiting_payment": "Awaiting payment"}[order.status]
    return click_to_chat(f"Vyapaar · {status}\nOrder {order.id[:12].upper()} · ₹{order.total:.2f}"
                         f"\nRequested pickup: {pickup_time(order.pickup_at)}")
