"""Run against a disposable Vyapaar stack with a pre-provisioned test admin."""
from concurrent.futures import ThreadPoolExecutor
from json import dumps, loads
from os import environ
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = f"http://127.0.0.1:{int(environ['VYAPAAR_TENANT_TEST_PORT'])}/api/v1"
PASSWORD = "test-auth-password-2026"


def call(method, endpoint, expected=200, token=None, payload=None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = dumps(payload).encode()
    request = Request(BASE + endpoint, headers=headers, data=data, method=method)
    try:
        response = urlopen(request, timeout=20)
    except HTTPError as error:
        response = error
    with response:
        body = response.read()
        assert response.status == expected, (method, endpoint, response.status, body)
        return loads(body) if body else None


def login(email, channel="mobile", expected=200):
    return call("POST", "/auth/login", expected, payload={"email": email, "password": PASSWORD, "channel": channel})


def run():
    admin_email = "admin@tenant-test.invalid"
    admin = login(admin_email, "management")["access_token"]
    login(admin_email, "mobile", 403)
    call("GET", "/shops", 401)
    shop_a, shop_b = [
        call("POST", "/platform/shops", 201, admin, {"name": f"Shop {letter}", "city": "Test City", "is_public": True})["id"]
        for letter in ("A", "B")
    ]
    seller_email = "seller@tenant-test.invalid"
    member = call("POST", f"/platform/shops/{shop_a}/members", 201, admin, {
        "email": seller_email, "full_name": "Tenant A Seller", "password": PASSWORD,
    })
    seller = login(seller_email)["access_token"]
    management = login(seller_email, "management")["access_token"]
    assert [shop["id"] for shop in call("GET", "/shops", token=seller)] == [shop_a]
    call("GET", "/platform/overview", 403, seller)
    call("GET", "/platform/activity?days=7", 403, seller)
    call("POST", "/platform/shops", 403, seller, {"name": "Invalid", "city": "Invalid"})
    assert {row["id"] for row in call("GET", "/platform/overview", token=admin)} >= {shop_a, shop_b}
    for endpoint in ("/products", "/dashboard/summary", "/customers", "/transactions", "/orders", "/ai/analyses"):
        call("GET", f"{endpoint}?shop_id={shop_b}", 404, seller)
        call("GET", f"{endpoint}?shop_id={shop_b}", token=admin)

    def add(shop_id, token, name, quantity, expected=200):
        return call("POST", "/products/verify", expected, token, {
            "shop_id": shop_id, "name": name, "quantity": quantity, "price": 19.50,
        })

    add(shop_b, seller, "Forbidden", 5, 404)
    product_a = add(shop_a, management, "Rice packs", 5)["id"]
    product_b = add(shop_b, admin, "Other shop rice", 6)["id"]
    call("GET", f"/products/{product_b}?shop_id={shop_a}", 404, seller)
    call("PATCH", f"/products/{product_b}", 404, seller, {"shop_id": shop_b, "quantity": 1})
    call("DELETE", f"/products/{product_b}?shop_id={shop_a}", 404, seller)

    def customer(name):
        email = f"{name}@tenant-test.invalid"
        data = call("POST", "/auth/register", 201, payload={
            "email": email, "full_name": f"Customer {name.upper()}", "password": PASSWORD, "role": "platform_admin",
        })
        assert data["account"]["role"] == "customer"
        login(email, "management", 403)
        return data["access_token"]

    c1, c2 = customer("first"), customer("second")
    call("GET", "/shops", 403, c1)
    call("GET", "/platform/overview", 403, c2)
    assert len(call("GET", f"/storefront/shops/{shop_a}/products")) == 1
    checkout = f"/storefront/shops/{shop_a}/orders"

    def basket(product, quantity):
        return {"request_id": str(uuid4()), "items": [{"product_id": product, "quantity": quantity}]}

    call("POST", checkout, 401, payload=basket(product_a, 1))
    call("POST", checkout, 403, management, basket(product_a, 1))
    call("POST", checkout, 409, c1, basket(product_b, 1))
    payload = basket(product_a, 2)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, retry = pool.map(lambda _: call("POST", checkout, 201, c1, payload), range(2))
    assert first["id"] == retry["id"] and first["total"] == 39 and first["customer_name"] == "Customer FIRST"
    call("POST", checkout, 409, c2, payload)
    assert [order["id"] for order in call("GET", "/storefront/me/orders", token=c1)] == [first["id"]]
    assert call("GET", "/storefront/me/orders", token=c2) == []

    def details(token=seller):
        return call("GET", f"/products/{product_a}?shop_id={shop_a}", token=token)

    assert details()["quantity"] == 3
    endpoint = f"/orders/{first['id']}/status"
    call("PATCH", f"{endpoint}?shop_id={shop_a}", 403, admin, {"status": "ready"})
    call("PATCH", f"{endpoint}?shop_id={shop_a}", 403, management, {"status": "ready"})
    call("PATCH", f"{endpoint}?shop_id={shop_b}", 404, seller, {"status": "ready"})
    call("PATCH", f"{endpoint}?shop_id={shop_a}", token=seller, payload={"status": "ready"})
    completed = {"status": "completed", "payment_method": "upi"}
    call("PATCH", f"{endpoint}?shop_id={shop_a}", token=seller, payload=completed)
    call("PATCH", f"{endpoint}?shop_id={shop_a}", token=seller, payload=completed)
    transactions = call("GET", f"/transactions?shop_id={shop_a}", token=management)
    assert len(transactions) == 1 and transactions[0]["total_amount"] == 39 and transactions[0]["payment_method"] == "upi"
    assert call("GET", f"/transactions?shop_id={shop_b}", token=admin) == []
    report = call("GET", "/platform/activity?days=7", token=admin)
    assert len(report["sales"]) == 7 and sum(day["revenue"] for day in report["sales"]) == 39
    assert sum(day["sales_count"] for day in report["sales"]) == 1
    assert report["transactions"][0]["shop_id"] == shop_a and report["transactions"][0]["amount"] == 39
    assert call("GET", "/storefront/me/orders", token=c1)[0]["status"] == "completed"

    another = call("POST", checkout, 201, c2, basket(product_a, 1))
    assert details()["quantity"] == 2
    call("PATCH", f"/orders/{another['id']}/status?shop_id={shop_a}", token=seller, payload={"status": "cancelled"})
    assert details()["quantity"] == 3
    assert call("GET", f"/customers?shop_id={shop_a}", token=management)[0]["email"].endswith("@tenant-test.invalid")

    call("POST", f"/platform/shops/{shop_b}/members", 201, admin, {"email": seller_email})
    assert {shop["id"] for shop in call("GET", "/shops", token=management)} == {shop_a, shop_b}
    call("DELETE", f"/platform/shops/{shop_a}/members/{member['id']}", 204, admin)
    call("GET", f"/products?shop_id={shop_a}", 404, management)
    call("PUT", f"/shops/{shop_b}", token=management, payload={"name": "Shop B edited", "city": "Test City", "is_public": False})
    call("GET", f"/storefront/shops/{shop_b}/products", 404)
    call("POST", "/auth/logout", 204, management)
    call("GET", "/shops", 401, management)
    print("Tenant checks passed: role boundaries, shop boundaries, membership revocation, customer isolation, and mobile fulfillment ledger.")


if __name__ == "__main__":
    run()
