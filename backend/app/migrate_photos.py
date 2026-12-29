"""Dry-run by default. Only an exact match in the reviewed manifest can add a gallery."""
import argparse
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path

from PIL import Image
from sqlalchemy import inspect, select, text

from .database import engine, SessionLocal
from .models.entities import Product, ProductPhoto, ProductGallery
from .services import object_storage
from .services.product_images import CATALOG, local_path, object_key, save_file

IDENTITY = ("id", "shop_id", "barcode", "brand", "name", "unit", "category")
REPORT_DIR = CATALOG.parent / "migration"


def fingerprint(db):
    # Record hashes only, never copy customer data into the backup.
    return {table: db.execute(text(f"SELECT count(*), md5(coalesce(string_agg(md5(row_to_json(t)::text),"
                                    f" '' ORDER BY id), '')) FROM {table} t")).one()._asdict()
            for table in ("products", "pickup_orders", "pickup_items", "transactions")
            } if db.get_bind().dialect.name == "postgresql" else {}


def snapshot(db):
    galleries = inspect(db.connection()).has_table("product_galleries")
    columns = [getattr(Product, k) for k in IDENTITY]
    rows = [dict(row) for row in db.execute(select(*columns).order_by(Product.id)).mappings()]
    old = dict(db.execute(select(ProductPhoto.product_id, ProductPhoto.object_key)).all())
    current = {p.product_id: p.images for p in db.scalars(select(ProductGallery))} if galleries else {}
    for row in rows:
        row["legacy"] = old.get(row["id"])
        row["gallery"] = current.get(row["id"])
    return rows


def validate(data, ref):
    if len(data) != ref["bytes"] or sha256(data).hexdigest() != ref["id"]:
        raise ValueError(f"Checksum mismatch for {ref['key']}")
    with Image.open(BytesIO(data), formats=["WEBP"]) as photo:
        photo.load()
        if photo.is_animated or max(photo.size) > 1200:
            raise ValueError(f"Invalid WebP for {ref['key']}")


def run(apply=False, r2=False):
    manifest = json.loads((CATALOG / "manifest.json").read_text(encoding="utf-8"))
    if r2 and not object_storage.configured():
        raise SystemExit("Configure R2 before copying the catalogue.")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    with SessionLocal() as db:
        before = snapshot(db)
        initial = fingerprint(db)
        if apply:
            REPORT_DIR.mkdir(parents=True, exist_ok=True)
            with (REPORT_DIR / f"{stamp}-backup.json").open("x", encoding="utf-8") as f:
                json.dump({"products": before, "fingerprints": initial}, f, indent=2)
            ProductGallery.__table__.create(db.connection(), checkfirst=True)
        changes, missing, existing, ready = [], [], [], {}
        total = 0
        for row in before:
            pid = row["id"]
            entry = manifest.get(str(pid))
            if not entry or any(entry.get(k) != row[k] for k in IDENTITY):
                if row["gallery"] or (row["legacy"] and row["gallery"] is None):
                    existing.append(pid)
                else:
                    missing.append({"id": pid, "name": row["name"], "brand": row["brand"]})
                continue
            ref = entry["photo"]
            if not ref.get("credit") or ref["location"] != "catalog":
                raise ValueError(f"Unreviewed photo for {pid}")
            data = local_path("catalog", ref["key"]).read_bytes()
            validate(data, ref)
            # Never reinstate a deleted photo or overwrite a seller edit.
            if row["legacy"] or (row["gallery"] is not None and not (r2 and row["gallery"] == [ref])):
                if row["gallery"] == [ref]:
                    total += len(data)
                elif row["gallery"] == []:
                    missing.append({"id": pid, "name": row["name"], "brand": row["brand"]})
                else:
                    existing.append(pid)
                continue
            changes.append(pid)
            total += len(data)
            ready[pid] = (row, ref)
        if apply and ready:
            if r2:
                # Avoid holding row locks over network I/O. Keys are immutable and retryable.
                from types import SimpleNamespace
                for pid, (row, ref) in ready.items():
                    obj = SimpleNamespace(**row)
                    if object_key(obj, ref["id"]) != ref["key"]:
                        raise ValueError(f"Unexpected path for {pid}")
                    data = local_path("catalog", ref["key"]).read_bytes()
                    uploaded = save_file(obj, data, "r2", ref["credit"])
                    validate(object_storage.read(uploaded["key"]), uploaded)
                    ready[pid] = (row, uploaded)
            products = {p.id: p for p in db.scalars(select(Product).where(Product.id.in_(changes))
                        .order_by(Product.id).with_for_update().execution_options(populate_existing=True))}
        for pid in changes if apply else []:
            row, ref = ready[pid]
            product = products.get(pid)
            if (not product or any(getattr(product, k) != row[k] for k in IDENTITY)
                    or product.legacy_photo or (product.gallery.images if product.gallery else None) != row["gallery"]):
                raise RuntimeError(f"Concurrent change to product {pid}. Retry migration.")
            if object_key(product, ref["id"]) != ref["key"]:
                raise ValueError(f"Unexpected path for {pid}")
            if product.gallery is None:
                product.gallery = ProductGallery(images=[ref])
            else:
                product.gallery.images = [ref]
        if apply:
            db.flush()
            if fingerprint(db) != initial:
                raise RuntimeError("Business data changed during migration. Retry when inventory is quiet.")
            db.commit()
        report = {"apply": apply, "scanned": len(before), "changed": len(changes), "ids": changes,
                  "missing": missing, "preserved": existing, "catalog_bytes": total}
        if apply:
            (REPORT_DIR / f"{stamp}-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(json.dumps(report))
        return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--r2", action="store_true", help="Copy matching bundled photos to configured R2.")
    args = parser.parse_args()
    run(args.apply, args.r2)
