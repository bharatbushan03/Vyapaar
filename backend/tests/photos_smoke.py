"""Isolated gallery, migration, draft capture and tenant tests. No provider traffic."""
from io import BytesIO
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select


def run(root):
    os.environ.update(DATABASE_URL=f"sqlite:///{root.as_posix()}/photos.db", UPLOAD_DIR=str(root),
                      REQUIRE_POSTGRES="false", R2_ENDPOINT="", GEMINI_API_KEY="", GNANI_API_KEY="",
                      ELASTICSEARCH_URL="", CASHFREE_CLIENT_ID="", CASHFREE_CLIENT_SECRET="",
                      STOREFRONT_SHOP_IDS="2")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from app.access import hash_password
    from app.database import SessionLocal
    from app.main import app
    from app.models.entities import Product, Shop, ProductGallery
    from app.models.identity import Account, ShopMembership
    from app import migrate_photos as migration
    from app.services.product_images import CATALOG

    migration.REPORT_DIR = root / "migration"
    manifest = json.loads((CATALOG / "manifest.json").read_text(encoding="utf-8"))
    with TestClient(app) as client:
        with SessionLocal.begin() as db:
            seller = Account(email="photos@example.invalid", password_hash=hash_password("photos-local-test"),
                             full_name="Shop owner", role="shopkeeper")
            db.add_all([seller, Shop(id=2, name="Sample"), Shop(id=3, name="Other")])
            db.flush()
            db.add(ShopMembership(account_id=seller.id, shop_id=2))
            for pid in ("6", "7"):
                fields = {k:manifest[pid][k] for k in migration.IDENTITY}
                if pid == "7":
                    fields["name"] = "Reassigned ID"
                db.add(Product(**fields, price=50, quantity=10, verified=True))
            db.add(Product(id=150, shop_id=3, name="Other"))
        assert migration.run()["changed"] == 1 and not migration.REPORT_DIR.exists()
        assert migration.run(True)["changed"] == 1
        assert migration.run(True)["changed"] == 0
        assert len(list(migration.REPORT_DIR.glob("*-backup.json"))) == 2
        url = "/api/v1/products/6/photos"
        def update(ids, order, files=None, code=200, endpoint=url, shop=2):
            response = client.put(endpoint, data={"shop_id":shop, "expected":json.dumps(ids),
                "order":json.dumps(order)}, files=files)
            assert response.status_code == code, (code, response.status_code, response.text[:300])
            return response.json()
        update([], [], code=401)
        token = client.post("/api/v1/auth/login", json={"email":seller_email,"password":"photos-local-test"}).json()["access_token"]
        client.headers.update({"Authorization":f"Bearer {token}"})
        update([], [], code=404, shop=3)
        update([], [], code=404, endpoint="/api/v1/products/150/photos")
        def catalog():
            return next(p for p in client.get("/api/v1/storefront/shops/2/products").json() if p["id"] == 6)
        current = catalog()
        assert client.get(current["image_url"]).status_code == 200
        ids = [current["photos"][0]["id"]]
        update([], [], code=409)
        update(ids, ["../other.webp"], code=422)

        def sample(color, size=(200,360), animated=False):
            buf = BytesIO()
            im = Image.new("RGB", size, color)
            if animated:
                im.save(buf,"WEBP",save_all=True,append_images=[Image.new("RGB",size,"blue")])
            else:
                im.save(buf,"PNG")
            return ("files",("../../sample.png",buf.getvalue(),"image/webp" if animated else "image/png"))
        red, green = sample("red"), sample("green")
        update(ids,["new:0"],[sample("red",(32,600))],422)
        update(ids,["new:0"],[sample("red",animated=True)],415)
        update(ids,["new:0"],[("files",("fake.jpg",red[1][1],"image/jpeg"))],415)
        update(ids,["new:0"],[("files",("big.png",b"0"*(12*1024**2+1),"image/png"))],413)
        update(ids,["new:0","new:1"],[red,red],409)
        assert catalog() == current
        result = update(ids,["new:0","new:1"],[red,green])
        assert client.get(current["image_url"]).status_code == 404
        assert result["image_url"] == catalog()["image_url"]
        ids = [p["id"] for p in result["photos"]]
        assert len(ids) == 2 and len(set(ids)) == 2
        for photo in result["photos"]:
            res = client.get(photo["url"])
            assert res.status_code == 200 and res.headers["content-type"] == "image/webp"
            assert Image.open(BytesIO(res.content)).size == (200,360)
        update(ids,ids+["new:0"],[red],409)
        reordered = update(ids,ids[::-1])
        assert reordered["image_url"] == result["photos"][1]["url"]
        assert not update(ids[::-1],[])["photos"]
        assert not list(root.rglob("*.webp"))
        assert migration.run(True)["changed"] == 0
        assert not catalog()["image_url"]
        fields = json.dumps(dict(shop_id=2,name="New item",price=6,quantity=9,category="../../tea"))
        endpoint = "/api/v1/products/with-photos"
        assert client.post(endpoint,data={"fields":fields},files=[red,red]).status_code == 409
        saved = client.post(endpoint,data={"fields":fields},files=[red,green]).json()
        assert len(saved["photos"]) == 2
        draft = client.post("/api/v1/ai/analyze-product",data={"shop_id":2},files=[("images",red[1])]).json()
        verified = client.post("/api/v1/products/verify",json={"name":"Scan","shop_id":2,"analysis_id":draft["analysis_id"]})
        assert verified.status_code == 200 and client.get(verified.json()["image_url"]).status_code==200
        with SessionLocal() as db:
            assert len(db.scalars(select(Product).where(Product.name=="New item")).all()) == 1
            assert db.get(Product,6).quantity==10 and db.get(Product,6).price==50
            assert db.get(ProductGallery,7) is None
        print("Photo checks passed")


if __name__ == "__main__":
    seller_email = "photos@example.invalid"
    with TemporaryDirectory() as tmp:
        try:
            run(Path(tmp))
        finally:
            if database := sys.modules.get("app.database"):
                database.engine.dispose()
