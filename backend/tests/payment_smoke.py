"""Run from backend with httpx installed: python tests/payment_smoke.py"""

from base64 import b64encode
from copy import deepcopy
from decimal import Decimal
from hmac import digest
from io import BytesIO
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image

PASSWORD = "test-mobile-password-2026"
SECRET = "local-cashfree-test-only"


def run(directory: Path):
    os.environ.update(
        DATABASE_URL=f"sqlite:///{directory.joinpath('vyapaar.db').as_posix()}",
        ELASTICSEARCH_URL="",
        REQUIRE_POSTGRES="false", CASHFREE_MODE="sandbox", CASHFREE_CLIENT_ID="mock",
        CASHFREE_CLIENT_SECRET=SECRET, CASHFREE_WEBHOOK_URL="",
        UPLOAD_DIR=str(directory / "uploads"), GEMINI_API_KEY="", R2_ENDPOINT="",
    )
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.database import SessionLocal
    from app.main import app
    from app.models.identity import Account
    from app.access import hash_password

    links = {}

    def provider(method, path, body=None, **options):
        if path.startswith("/easy-split/vendors/"):
            return {"vendor_id": path.rsplit("/", 1)[-1], "status": "ACTIVE"}
        if method == "POST" and path == "/links":
            assert options["key"] == body["link_id"].removeprefix("vp_")
            assert body["link_partial_payments"] is False
            assert body["order_splits"] == [{"vendor_id": "demo_vendor", "amount": 39.0}]
            link = {
                **body, "cf_link_id": len(links) + 1, "link_status": "ACTIVE", "link_amount_paid": 0,
                "link_url": "https://payments-test.cashfree.com/links/example",
            }
            links[body["link_id"]] = link
            return deepcopy(link)
        parts = path.split("/")
        if parts[1] == "links" and len(parts) == 3:
            return deepcopy(links.get(parts[2]))
        if parts[1] == "links" and path.endswith("/orders?status=ALL"):
            return []
        if parts[1] == "links" and path.endswith("/cancel"):
            links[parts[2]]["link_status"] = "CANCELLED"
            return deepcopy(links[parts[2]])
        raise AssertionError((method, path))

    with patch("app.services.cashfree.request", side_effect=provider), TestClient(app) as client:
        with SessionLocal.begin() as db:
            db.add(Account(email="admin@payment-test.invalid", full_name="Platform Test",
                           role="platform_admin", password_hash=hash_password(PASSWORD)))

        def call(method, path, expected=200, token=None, payload=None, **kwargs):
            response = client.request(method, "/api/v1" + path, json=payload, **kwargs,
                                      headers={"Authorization": f"Bearer {token}"} if token else None)
            assert response.status_code == expected, (method, path, response.status_code, response.text)
            return response.json() if response.content else None

        def login(email, channel="mobile"):
            return call("POST", "/auth/login", payload={"email": email, "password": PASSWORD,
                                                       "channel": channel})["access_token"]

        def register(name):
            return call("POST", "/auth/register", 201, payload={
                "email": f"{name}@payment-test.invalid", "password": PASSWORD, "full_name": name.title(),
            })["access_token"]

        admin = login("admin@payment-test.invalid", "management")
        buyer, other_buyer = register("buyer"), register("other")
        storefront = call("POST", "/platform/shops", 201, admin, {
            "name": "Payment test shop", "city": "Test City", "is_public": True,
        })["id"]
        for email, shop_id in [("seller", storefront), ("elsewhere", 1)]:
            call("POST", f"/platform/shops/{shop_id}/members", 201, admin, {
                "email": f"{email}@payment-test.invalid", "full_name": email.title(), "password": PASSWORD,
            })
        seller, outsider = login("seller@payment-test.invalid"), login("elsewhere@payment-test.invalid")
        config = f"/platform/shops/{storefront}/payment-account"
        call("PUT", config, 403, seller, {"vendor_id": "demo_vendor"})
        call("PUT", config, 200, admin, {"vendor_id": "demo_vendor"})
        call("PUT", "/platform/shops/1/payment-account", 409, admin, {"vendor_id": "demo_vendor"})
        call("GET", f"/shops/{storefront}/payment-account", 404, outsider)
        assert call("GET", f"/shops/{storefront}/payment-account", token=seller)["online_payments"]
        assert any(shop["id"] == storefront and shop["online_payments"] for shop in call("GET", "/storefront/shops"))

        image = BytesIO()
        Image.new("RGB", (256, 256), "white").save(image, format="JPEG")
        image_fields = {"images": ("test.jpg", image.getvalue(), "image/jpeg")}
        call("POST", "/ai/analyze-product", 404, outsider, files=image_fields, data={"shop_id": storefront})
        with patch("app.routers.core.analyze_images", return_value={"name": "Reviewed rice"}):
            draft = call("POST", "/ai/analyze-product", 200, seller,
                         files=image_fields, data={"shop_id": storefront})
        product = call("POST", "/products/verify", token=seller, payload={
            "shop_id": storefront, "name": draft["draft"]["name"], "price": 19.50, "quantity": 8,
            "analysis_id": draft["analysis_id"],
        })["id"]
        call("POST", "/products/verify", 409, seller, {
            "shop_id": storefront, "name": "Repeated", "analysis_id": draft["analysis_id"],
        })
        order_path = f"/storefront/shops/{storefront}/orders"

        def reserve():
            payload = {"request_id": str(uuid4()), "payment_mode": "online", "payment_phone": "9876543210",
                       "items": [{"product_id": product, "quantity": 2}]}
            order = call("POST", order_path, 201, buyer, payload)
            assert order["status"] == "awaiting_payment" and order["payment_status"] == "pending"
            assert call("POST", order_path, 201, buyer, payload)["id"] == order["id"]
            return order

        def stock():
            return call("GET", f"/products/{product}?shop_id={storefront}", token=seller)["quantity"]

        order = reserve()
        order_id = order["id"]
        payment_path = f"/payments/orders/{order_id}"
        fulfillment = f"/orders/{order_id}/status?shop_id={storefront}"
        assert stock() == 6
        call("PATCH", f"/products/{product}", 409, seller, {"shop_id": storefront, "quantity": 10, "expected_quantity": 8})
        call("PATCH", fulfillment, 409, seller, {"status": "ready"})
        call("POST", payment_path + "/checkout", 404, other_buyer)
        call("POST", payment_path + "/refresh", 404, outsider)
        first = call("POST", payment_path + "/checkout", token=buyer)
        assert first["checkout_url"] == call("POST", payment_path + "/checkout", token=buyer)["checkout_url"]
        assert len(links) == 1

        merchant_link = "vp_" + order_id
        original_link = deepcopy(links[merchant_link])
        for field, invalid in (("link_id", "wrong-reference"), ("link_currency", "USD"),
                               ("link_amount", 38), ("cf_link_id", "wrong-provider-reference")):
            links[merchant_link][field] = invalid
            call("POST", payment_path + "/refresh", 502, buyer)
            links[merchant_link] = deepcopy(original_link)
        assert call("POST", payment_path + "/refresh", token=buyer)["payment_status"] == "pending"
        assert stock() == 6
        event = json.dumps({"data": {"link_id": merchant_link}, "type": "PAYMENT_LINK_EVENT"}).encode()
        timestamp = "1760000000000"
        signature = b64encode(digest(SECRET.encode(), timestamp.encode() + event, "sha256")).decode()
        url = "/api/v1/payments/cashfree/webhook"
        assert client.post(url, content=event).status_code == 401
        signed = {"x-webhook-timestamp": timestamp, "x-webhook-signature": signature}
        links[merchant_link].update(link_status="PAID", link_amount_paid=Decimal("1.00"))
        assert client.post(url, content=event, headers=signed).status_code == 502
        assert call("GET", "/storefront/me/orders", token=buyer)[0]["status"] == "awaiting_payment"
        links[merchant_link]["link_amount_paid"] = Decimal("39.00")
        for _ in range(2):
            assert client.post(url, content=event, headers=signed).status_code == 204
        assert call("POST", payment_path + "/refresh", token=seller)["payment_status"] == "paid"
        call("PATCH", fulfillment, 409, seller, {"status": "cancelled"})
        call("PATCH", fulfillment, token=seller, payload={"status": "ready"})
        for _ in range(2):
            call("PATCH", fulfillment, token=seller, payload={"status": "completed"})
        ledger = call("GET", f"/transactions?shop_id={storefront}", token=seller)
        assert len(ledger) == 1 and ledger[0]["total_amount"] == 39 and ledger[0]["payment_method"] == "cashfree"

        cancelled = reserve()
        second_path = f"/payments/orders/{cancelled['id']}"
        call("POST", second_path + "/checkout", token=buyer)
        assert stock() == 4
        assert call("POST", second_path + "/cancel", token=buyer)["status"] == "cancelled"
        call("POST", second_path + "/cancel", token=seller)
        assert stock() == 6

        expired = reserve()
        third_path = f"/payments/orders/{expired['id']}"
        call("POST", third_path + "/checkout", token=buyer)
        links["vp_" + expired["id"]]["link_status"] = "EXPIRED"
        assert call("POST", third_path + "/refresh", token=buyer)["payment_status"] == "expired"
        assert stock() == 6
        unopened = reserve()
        assert call("POST", f"/payments/orders/{unopened['id']}/cancel", token=buyer)["status"] == "cancelled"
        assert len(links) == 3 and stock() == 6
    print("Mobile API checks passed: accounts, tenants, image review, stock changes, checkout, webhooks and ledger.")


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        try:
            run(Path(directory))
        finally:
            if database := sys.modules.get("app.database"):
                database.engine.dispose()
