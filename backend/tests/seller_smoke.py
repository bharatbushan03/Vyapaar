"""Check seller dashboard and stock changes against temporary SQLite, without external APIs."""
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient


def run(directory):
    os.environ.update(DATABASE_URL=f"sqlite:///{Path(directory).as_posix()}/shop.db",
                      REQUIRE_POSTGRES="false", GEMINI_API_KEY="", GNANI_API_KEY="",
                      ELASTICSEARCH_URL="", CASHFREE_CLIENT_ID="", CASHFREE_CLIENT_SECRET="")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.main import app
    from app.database import SessionLocal
    from app.models.entities import Shop, Product, Customer, Transaction, AIAnalysis
    from app.models.identity import Account, ShopMembership
    from app.access import hash_password

    with TestClient(app) as client:
        password = "local-test-seller-123"
        now = datetime.now(timezone.utc)
        with SessionLocal.begin() as db:
            seller = Account(email="sales@example.invalid", password_hash=hash_password(password),
                             full_name="Seller", role="shopkeeper")
            shop, other = Shop(name="Test", city="Jammu"), Shop(name="Other", city="Delhi")
            db.add_all([shop, other, seller])
            db.flush()
            sid, oid = shop.id, other.id
            db.add(ShopMembership(shop_id=sid, account_id=seller.id))
            for pid, store in [(10, sid), (11, sid), (12, oid)]:
                db.add(Product(id=pid, shop_id=store, name=f"Product {pid}", quantity=5, price=20, unit="kg"))
            db.add(Customer(id=1, shop_id=sid, full_name="Sample", email="sample@example.invalid", created_at=now))
            db.add(AIAnalysis(shop_id=sid, image_paths=[], result={"name": "Tea"}))
            db.add(AIAnalysis(shop_id=sid, image_paths=[], result={}, status="verified"))
            db.flush()
            for i, status in enumerate(["completed", "cancelled"], 1):
                db.add(Transaction(id=i, shop_id=sid, customer_id=1, product_id=10, quantity=2, unit_price=20,
                                   total_amount=40, transaction_ref=str(i), payment_method="upi", status=status,
                                   purchased_at=now))
        token = client.post("/api/v1/auth/login", json={"email":"sales@example.invalid", "password":password}).json()["access_token"]
        client.headers.update({"Authorization": f"Bearer {token}"})
        summary = client.get(f"/api/v1/dashboard/summary?shop_id={sid}").json()
        assert len(summary["sales_week"]) == 7
        assert summary["sales_week"][-1]["revenue"] == summary["sales_revenue"] == 40
        assert summary["weekly_units"] == {"10": 2}
        assert client.get(f"/api/v1/dashboard/summary?shop_id={oid}").status_code == 404
        drafts = client.get(f"/api/v1/ai/analyses?shop_id={sid}&pending=true").json()
        assert [r["draft"]["name"] for r in drafts] == ["Tea"]

        def save(*changes, shop_id=sid):
            return client.post("/api/v1/inventory/stock-changes", json={"shop_id":shop_id, "changes":changes})

        first = dict(product_id=10, expected_quantity=5, expected_price=20, expected_unit="kg", quantity=7.25)
        second = dict(product_id=11, expected_quantity=5, expected_price=20, expected_unit="kg", price=24)
        assert save(first, first).status_code == 422
        assert save(first, dict(second, product_id=12)).status_code == 409
        assert save(first, shop_id=oid).status_code == 404
        assert save(first, dict(second, expected_price=21)).status_code == 409
        assert save(first, dict(second, expected_unit="pieces")).status_code == 409
        assert save(first, dict(second, expected_quantity=8)).status_code == 409
        assert save(dict(first, quantity=2.35)).status_code == 422
        assert save(dict(first, name="Changed")).status_code == 422
        with SessionLocal() as db:
            assert db.get(Product, 10).quantity == 5
        changed = save(first, second)
        assert changed.status_code == 200, changed.text
        assert [(p["quantity"],p["price"]) for p in changed.json()] == [(7.25,20),(5,24)]
        assert save(first, second).status_code == 409
        print("Shop totals, label drafts, access control and atomic stock updates passed.")


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        try:
            run(tmp)
        finally:
            if database := sys.modules.get("app.database"):
                database.engine.dispose()
