"""Check new shop links against the disposable local tenant test server."""
from uuid import uuid4

from tenant_smoke import PASSWORD, call


def run():
    slug = f"sunrise-{uuid4().hex[:10]}"
    profile = {
        "category": "Kirana store",
        "address": "1 Test Street",
        "city": "Jammu",
        "state": "Jammu and Kashmir",
        "pin_code": "180001",
    }
    registered = call("POST", "/auth/shop-register", 201, payload={
        "full_name": "Test Owner", "email": f"{slug}@example.org", "password": PASSWORD,
        "mobile": "0000000000", "business_name": "Test Groceries",
        "slug": slug, "terms_accepted": True, **profile,
    })
    token = registered["access_token"]
    shop, = call("GET", "/shops", token=token)
    endpoint = f"/shops/{shop['id']}"
    public = f"/storefront/shops/by-slug/{slug}"
    call("GET", public, 404)
    settings = {"name": shop["name"], "city": profile["city"], "is_public": True}
    call("PUT", endpoint, token=token, payload=settings)
    storefront = call("GET", public)
    assert storefront["id"] == shop["id"]
    assert storefront["whatsapp_enabled"] is False
    assert storefront["phone"] == "0000000000"
    for field, expected in profile.items():
        assert storefront[field] == expected, field
    call("PUT", endpoint, token=token, payload={**settings, "address": "New address"})
    assert call("GET", public)["address"] == "New address"
    call("PUT", endpoint, token=token, payload={**settings, "is_public": False})
    call("GET", public, 404)
    print("Shop visibility, public address and profile retention passed.")


if __name__ == "__main__":
    run()
