from base64 import b64encode
from decimal import Decimal
from hmac import compare_digest, digest
import json
import logging
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from fastapi import HTTPException

from ..config import settings

logger = logging.getLogger(__name__)
CHECKOUT_HOSTS = {"payments.cashfree.com", "payments-test.cashfree.com"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = build_opener(NoRedirect)


def configured():
    return bool(settings.cashfree_client_id and settings.cashfree_client_secret.get_secret_value())


def request(method: str, path: str, body=None, *, key=None, missing_ok=False, conflict_ok=False) -> Any:
    if not configured():
        raise HTTPException(503, "Online payments are not configured.")
    host = "api.cashfree.com" if settings.cashfree_mode == "production" else "sandbox.cashfree.com"
    headers = {
        "accept": "application/json",
        "content-type": "application/json",
        "x-api-version": "2026-01-01",
        "x-client-id": settings.cashfree_client_id,
        "x-client-secret": settings.cashfree_client_secret.get_secret_value(),
    }
    if key:
        headers["x-idempotency-key"] = key
    call = Request(f"https://{host}/pg{path}", method=method, headers=headers,
                   data=json.dumps(body).encode() if body is not None else None)
    try:
        with opener.open(call, timeout=6) as response:
            return json.load(response, parse_float=Decimal)
    except HTTPError as error:
        if (error.code == 404 and missing_ok) or (error.code == 409 and conflict_ok):
            return None
        logger.warning("Cashfree API returned HTTP %s for %s", error.code, method)
        raise HTTPException(502, "The payment provider could not complete the request. Try again shortly.") from None
    except (URLError, TimeoutError, ValueError):
        raise HTTPException(502, "The payment provider is temporarily unavailable. Try again shortly.") from None


def link_path(link_id: str):
    return f"/links/{quote(link_id, safe='')}"


def vendor_active(vendor_id: str):
    vendor = request("GET", f"/easy-split/vendors/{quote(vendor_id, safe='')}", missing_ok=True)
    return isinstance(vendor, dict) and vendor.get("vendor_id") == vendor_id and vendor.get("status") == "ACTIVE"


def checkout_url(value):
    if isinstance(value, str) and len(value) <= 512:
        parsed = urlsplit(value)
        if parsed.scheme == "https" and parsed.netloc in CHECKOUT_HOSTS:
            return value
    raise HTTPException(502, "The payment provider did not return a valid checkout link.")


def valid_webhook(raw: bytes, timestamp: str, signature: str):
    secret = settings.cashfree_client_secret.get_secret_value()
    if not secret or not timestamp or not signature:
        return False
    expected = b64encode(digest(secret.encode(), timestamp.encode() + raw, "sha256"))
    return compare_digest(expected, signature.encode())
