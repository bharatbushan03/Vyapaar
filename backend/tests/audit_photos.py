"""Read-only check of the configured catalogue. Run after app.migrate_photos."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import json
from pathlib import Path
import sys

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.database import SessionLocal
from app.main import app
from app.migrate_photos import REPORT_DIR, IDENTITY, fingerprint, validate
from app.models.entities import Product
from app.services import object_storage
from app.services.product_images import references


def check(entry):
    url, ref = entry
    if url.startswith("/api/v1/product-images/"):
        # No lifespan, background jobs or schema setup on the configured database.
        client = TestClient(app)
        try:
            response = client.get(url)
            response.raise_for_status()
            assert response.headers["content-type"] == "image/webp"
            data = response.content
        finally:
            client.close()
    else:
        assert url == object_storage.public_url(ref["key"])
        data = object_storage.read(ref["key"])
    if ref["location"] != "legacy":
        validate(data, ref)
    else:
        with Image.open(BytesIO(data)) as image:
            image.load()
    return len(data)


def audit():
    with SessionLocal() as db:
        products = list(db.scalars(select(Product).order_by(Product.id)))
        state = fingerprint(db)
        missing, tasks = [], []
        for product in products:
            refs = references(product)
            assert len(refs) == len(product.photos)
            if not refs:
                missing.append(product.id)
            else:
                assert product.image_url == product.photos[0]["url"]
                tasks.extend((photo["url"], ref) for photo, ref in zip(product.photos, refs))
        backups = sorted(REPORT_DIR.glob("*-backup.json"))
        if backups:
            before = json.loads(backups[-1].read_text(encoding="utf-8"))
            print("Business data matches last backup:", before["fingerprints"] == state)
            print("Product identities match:", [{k:getattr(p,k) for k in IDENTITY} for p in products] ==
                  [{k:r[k] for k in IDENTITY} for r in before["products"]])
        print("Row counts:", {table:v["count"] for table,v in state.items()})
    with ThreadPoolExecutor(max_workers=4) as workers:
        sizes = list(workers.map(check, tasks))
    print(json.dumps({"products":len(products), "photos":len(tasks), "missing":missing,
                      "unique_urls":len({url for url,_ in tasks}), "bytes":sum(sizes),
                      "max_bytes":max(sizes,default=0), "over_target":sum(n>=150000 for n in sizes)}))


if __name__ == "__main__":
    audit()
