"""The server owns all keys. Only web-ready, still WebP images leave this module."""
from hashlib import sha256
from io import BytesIO
import logging
from pathlib import Path
import re
from uuid import uuid4

from fastapi import HTTPException
from PIL import Image, ImageOps
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError

from ..config import settings
from ..models.entities import ProductGallery
from . import object_storage

logger = logging.getLogger(__name__)
CATALOG = Path(__file__).resolve().parents[2] / "storage" / "catalog"
TYPES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
LIMIT = 6
TARGET = 150_000


def optimize(data: bytes, mime: str) -> bytes:
    if mime not in TYPES:
        raise HTTPException(415, "Choose a JPEG, PNG or WebP photograph.")
    if len(data) > settings.max_upload_mb * 1024**2:
        raise HTTPException(413, f"Each photo must be at most {settings.max_upload_mb} MB.")
    try:
        with Image.open(BytesIO(data), formats=[TYPES[mime]]) as im:
            if im.width * im.height > 40_000_000 or max(im.size) > 12000:
                raise HTTPException(413, "Use a photo up to 40 megapixels and 12,000 pixels per side.")
            if min(im.size) < 128:
                raise HTTPException(422, "Both dimensions must be at least 128 pixels.")
            if getattr(im, "is_animated", False):
                raise HTTPException(415, "Animated files are not product photographs.")
            im.verify()
        with Image.open(BytesIO(data), formats=[TYPES[mime]]) as im:
            im.load()
            frame = ImageOps.exif_transpose(im)
            frame.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
            if "A" in frame.getbands() or "transparency" in frame.info:
                rgba = frame.convert("RGBA")
                frame = Image.new("RGB", frame.size, "white")
                frame.paste(rgba, mask=rgba.getchannel("A"))
            else:
                frame = frame.convert("RGB")
            frame.info.clear()
            for edge, quality in ((1200, 86), (1080, 81), (960, 77), (820, 75), (700, 72), (560, 72)):
                frame.thumbnail((edge, edge), Image.Resampling.LANCZOS)
                out = BytesIO()
                frame.save(out, "WEBP", quality=quality, method=5)
                if out.tell() < TARGET:
                    break
            return out.getvalue()
    except Image.DecompressionBombError:
        raise HTTPException(413, "Image dimensions exceed the upload limit.") from None
    except (OSError, ValueError, SyntaxError, EOFError):
        raise HTTPException(415, "Corrupt photograph or incorrect file type.") from None


def read_uploads(files):
    if len(files) > LIMIT:
        raise HTTPException(422, "Choose up to six photos.")
    remaining = 24 * 1024**2
    result = []
    for upload in files:
        data = upload.file.read(min(remaining, settings.max_upload_mb * 1024**2) + 1)
        remaining -= len(data)
        if remaining < 0:
            raise HTTPException(413, "Choose up to 24 MB of photos at a time.")
        result.append(optimize(data, upload.content_type))
    return result


def from_analysis(product, source):
    """Accept only server-created draft keys, including pre-upgrade captures."""
    match = re.fullmatch(rf"(?:(drafts|products)/{product.shop_id}/)?[0-9a-f]{{32}}\.(jpg|png|webp)", source)
    if not match:
        return None
    try:
        data = object_storage.read(source) if match[1] else (Path(settings.upload_dir) / source).read_bytes()
        if match[1] == "products" or match[2] != "webp":
            data = optimize(data, {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}[match[2]])
        return save_file(product, data)
    except (FileNotFoundError, HTTPException):
        logger.warning("Old capture unavailable for product %s", product.id)
        return None
    except Exception:
        raise HTTPException(502, "Could not retrieve the draft photo. Retry verification.") from None


def discard_draft(source, shop_id):
    try:
        if re.fullmatch(rf"drafts/{shop_id}/[0-9a-f]{{32}}\.webp", source):
            object_storage.delete(source)
        elif re.fullmatch(r"[0-9a-f]{32}\.webp", source):
            (Path(settings.upload_dir) / source).unlink(missing_ok=True)
    except Exception:
        logger.warning("Draft cleanup pending", exc_info=True)


def object_key(product, digest):
    category = re.sub("[^a-z0-9]+", "-", product.category.lower()).strip("-")[:80] or "other"
    return f"products/{product.shop_id}/{category}/{product.id}/{digest}.webp"


def local_path(location, key):
    root = (CATALOG if location == "catalog" else Path(settings.upload_dir)).resolve()
    path = (root / key).resolve()
    if not path.is_relative_to(root) or not key.startswith("products/"):
        raise ValueError("Invalid photo path")
    return path


def references(product):
    if product.gallery is not None:
        return product.gallery.images
    if product.legacy_photo:
        key = product.legacy_photo.object_key
        if key.startswith(f"products/{product.shop_id}/") and ".." not in key:
            return [{"key": key, "id": sha256(key.encode()).hexdigest(), "location": "legacy"}]
    return []


def describe(product):
    photos = []
    for ref in references(product):
        if ref["location"] in ("r2", "legacy"):
            url = object_storage.public_url(ref["key"])
        else:
            url = f"/api/v1/product-images/{product.id}/{ref['id']}.webp"
        if url:
            photos.append({"id": ref["id"], "url": url, "credit": ref.get("credit")})
    return photos


def save_file(product, data, location=None, credit=None):
    location = location or ("r2" if object_storage.configured() else "local")
    digest = sha256(data).hexdigest()
    key = object_key(product, digest)
    if location == "r2":
        object_storage.put_webp(key, data)
    else:
        dest = local_path(location, key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if not dest.exists() or dest.read_bytes() != data:
            tmp = dest.with_suffix(f".{uuid4().hex}.tmp")
            try:
                tmp.write_bytes(data)
                tmp.replace(dest)
            finally:
                tmp.unlink(missing_ok=True)
    return {"id": digest, "location": location, "key": key, "bytes": len(data), "credit": credit}


def clean_removed(db, product_id, old):
    # Lock again after commit so a concurrent re-add cannot lose its file.
    from ..models.entities import Product
    managed = [r for r in old if r["location"] in ("r2", "local")]
    if not managed:
        return
    try:
        product = db.get(Product, product_id, with_for_update=True, populate_existing=True)
        if not product:
            return
        active = {r["key"] for r in references(product)}
        for ref in managed:
            key = ref["key"]
            if (key in active or not re.fullmatch(
                    rf"products/{product.shop_id}/[a-z0-9-]+/{product.id}/[0-9a-f]{{64}}\.webp", key)):
                continue
            if ref["location"] == "r2":
                object_storage.delete(key)
            else:
                local_path("local", key).unlink(missing_ok=True)
    except Exception:
        logger.warning("Photo cleanup pending for product %s", product_id, exc_info=True)
    finally:
        db.rollback()


def replace(db, product, expected, order, uploads):
    """An ordered allowlist is the complete gallery. Never accept client paths or URLs."""
    old = references(product)
    current = {ref["id"]: ref for ref in old}
    if expected != list(current):
        raise HTTPException(409, "Photos changed. Reopen the product before editing.")
    new = {f"new:{i}": data for i, data in enumerate(uploads)}
    if (len(order) > LIMIT or len(set(order)) != len(order) or not new.keys() <= set(order)
            or not set(order) <= current.keys() | new.keys()):
        raise HTTPException(422, "Invalid photo selection.")
    ids = [sha256(new[k]).hexdigest() if k in new else k for k in order]
    if len(ids) != len(set(ids)):
        raise HTTPException(409, "This photograph is already in the gallery.")
    written = []
    pid = product.id
    try:
        for k, digest in zip(order, ids):
            if digest not in current:
                ref = save_file(product, new[k])
                written.append(ref)
                current[digest] = ref
        images = [current[digest] for digest in ids]
        if product.gallery is None:
            product.gallery = ProductGallery(images=images)
        else:
            product.gallery.images = images
        db.commit()
    except Exception as exc:
        db.rollback()
        clean_removed(db, pid, written)
        if isinstance(exc, (StaleDataError, IntegrityError)):
            raise HTTPException(409, "Product changed. Reload and try again.") from None
        logger.exception("Saving photos failed for product %s", pid)
        raise HTTPException(502, "Could not save the photos. Try again.") from None
    clean_removed(db, pid, [r for r in old if r["id"] not in ids])
    db.refresh(product)
    return product
