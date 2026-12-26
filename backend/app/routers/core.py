from io import BytesIO
import logging
from pathlib import Path
from uuid import uuid4
from datetime import datetime, time, timedelta, timezone
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, Query
from sqlalchemy.orm import Session
from PIL import Image
from sqlalchemy import func, update
from ..database import get_db
from ..access import require_shop_access, require_staff
from ..models.identity import Account
from ..config import settings
from ..models.entities import Shop, Product, ProductPhoto, AIAnalysis, Customer, PickupOrder, Transaction
from ..schemas import VerifyProductRequest, ProductOut, StockBatch
from ..services.vision import analyze_images
from ..services import object_storage
from .activity import INDIA, sales_date

router = APIRouter(prefix="/api/v1")

logger = logging.getLogger(__name__)
IMAGE_TYPES = {"image/jpeg": ("JPEG", ".jpg"), "image/png": ("PNG", ".png"), "image/webp": ("WEBP", ".webp")}
# Leave room for base64 expansion and the JSON prompt in an inline Gemini request.
MAX_TOTAL_IMAGE_BYTES = 14 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
PRODUCT_FIELDS = ("name", "brand", "category", "quantity", "unit", "quality_note", "expiry_date", "batch_number", "barcode", "price")


@router.post("/ai/analyze-product")
def analyze_product(images: list[UploadFile] = File(...), shop_id: int = Form(1), db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    if not 1 <= len(images) <= 3:
        raise HTTPException(400, "Upload between 1 and 3 images per product.")
    if not db.get(Shop, shop_id):
        raise HTTPException(404, "Shop not found.")
    db.rollback()  # Release the read connection before contacting Gemini.

    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    paths: list[Path] = []
    total_bytes = 0
    committed = False
    uploaded_key = None
    try:
        for image in images:
            image_type = IMAGE_TYPES.get(image.content_type)
            if image_type is None:
                raise HTTPException(415, "Upload a JPEG, PNG, or WebP image.")
            expected_format, suffix = image_type
            limit = min(settings.max_upload_mb * 1024 * 1024, MAX_TOTAL_IMAGE_BYTES - total_bytes)
            data = image.file.read(limit + 1)
            if len(data) > limit:
                raise HTTPException(413, "Images exceed the per-file or combined upload limit.")
            total_bytes += len(data)
            try:
                with Image.open(BytesIO(data), formats=[expected_format]) as photo:
                    if photo.width * photo.height > MAX_IMAGE_PIXELS:
                        raise HTTPException(413, "Image dimensions exceed the upload limit.")
                    photo.verify()
                    # Decode the image as well. JPEG verify() alone accepts truncated files.
                with Image.open(BytesIO(data), formats=[expected_format]) as photo:
                    photo.load()
            except Image.DecompressionBombError:
                raise HTTPException(413, "Image dimensions exceed the upload limit.") from None
            except (OSError, SyntaxError, ValueError):
                raise HTTPException(415, "Image is corrupt or does not match its declared type.") from None

            path = upload_dir / f"{uuid4().hex}{suffix}"
            paths.append(path)
            path.write_bytes(data)

        try:
            result = analyze_images(paths)
        except (RuntimeError, OSError):
            logger.warning("AI image analysis failed", exc_info=True)
            raise HTTPException(502, "The AI vision provider could not analyze the images.") from None
        image_paths = [path.name for path in paths]
        if object_storage.configured():
            uploaded_key = f"products/{shop_id}/{uuid4().hex}{paths[0].suffix}"
            content_type = {".jpg":"image/jpeg", ".png":"image/png", ".webp":"image/webp"}[paths[0].suffix]
            try:
                object_storage.upload(uploaded_key, paths[0], content_type)
            except Exception:
                logger.exception("Product photo upload failed")
                raise HTTPException(502, "Could not store the product photo.") from None
            image_paths = [uploaded_key]
        record = AIAnalysis(shop_id=shop_id, image_paths=image_paths, result=result)
        db.add(record)
        db.flush()
        response = {"analysis_id": record.id, "status": record.status, "draft": result, "requires_owner_verification": True}
        db.commit()
        committed = True
        return response
    finally:
        if not committed and uploaded_key:
            try:
                object_storage.delete(uploaded_key)
            except Exception:
                logger.warning("Could not remove uncommitted product photo", exc_info=True)
        if not committed or uploaded_key:
            for path in paths:
                try:
                    path.unlink(missing_ok=True)
                except OSError:
                    logger.warning("Could not remove failed upload %s", path.name, exc_info=True)

@router.post("/products/verify", response_model=ProductOut)
def verify_product(payload: VerifyProductRequest, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, payload.shop_id)
    if not payload.name.strip():
        raise HTTPException(422, "Product name is required before verification.")
    if not db.get(Shop, payload.shop_id):
        raise HTTPException(404, "Shop not found.")
    if payload.analysis_id is not None:
        result = db.execute(
            update(AIAnalysis)
            .where(AIAnalysis.id == payload.analysis_id, AIAnalysis.shop_id == payload.shop_id,
                   AIAnalysis.status == "pending_review")
            .values(status="verified")
        )
        if result.rowcount == 0:
            record = db.get(AIAnalysis, payload.analysis_id)
            if record is None or record.shop_id != payload.shop_id:
                raise HTTPException(404, "Analysis not found.")
            raise HTTPException(409, "This analysis is no longer awaiting review.")
    product = Product(
        **payload.model_dump(include=set(PRODUCT_FIELDS)),
        shop_id=payload.shop_id,
        verified=True,
        status="active",
    )
    db.add(product)
    db.flush()
    if payload.analysis_id is not None:
        analysis = db.get(AIAnalysis, payload.analysis_id)
        if analysis and analysis.image_paths and analysis.image_paths[0].startswith(f"products/{payload.shop_id}/"):
            db.add(ProductPhoto(product_id=product.id, object_key=analysis.image_paths[0]))
    db.commit(); db.refresh(product)
    return product

@router.get("/products", response_model=list[ProductOut])
def list_products(shop_id: int = 1, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    return db.query(Product).filter(Product.shop_id == shop_id, Product.status != "archived").order_by(Product.created_at.desc()).all()

@router.get("/products/{product_id}", response_model=ProductOut)
def get_product(product_id: int, shop_id: int = 1, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == shop_id).first()
    if not product: raise HTTPException(404, "Product not found")
    return product

@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(product_id: int, payload: VerifyProductRequest, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, payload.shop_id)
    changes = payload.model_dump(include=set(PRODUCT_FIELDS), exclude_unset=True)
    if "name" in changes and not changes["name"]:
        raise HTTPException(422, "Product name is required.")
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == payload.shop_id,
                                       Product.status != "archived").with_for_update().first()
    if not product: raise HTTPException(404, "Product not found")
    if "expected_quantity" in payload.model_fields_set and product.quantity != payload.expected_quantity:
        raise HTTPException(409, "Stock changed while you were editing. Refresh inventory and try again.")
    if ("expected_price" in payload.model_fields_set and product.price != payload.expected_price or
            "expected_unit" in payload.model_fields_set and product.unit != payload.expected_unit):
        raise HTTPException(409, "Price or unit changed. Refresh inventory and review your changes.")
    for field, value in changes.items():
        setattr(product, field, value.strip() if isinstance(value, str) else value)
    db.commit(); db.refresh(product); return product

@router.post("/inventory/stock-changes", response_model=list[ProductOut])
def apply_stock_batch(payload: StockBatch, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    """Lock in a consistent order, then validate the full delivery before writing any line."""
    require_shop_access(db, account, payload.shop_id)
    changes = {entry.product_id: entry for entry in payload.changes}
    if len(changes) != len(payload.changes):
        raise HTTPException(422, "Use one change per product.")
    rows = db.query(Product).filter(
        Product.shop_id == payload.shop_id, Product.status == "active", Product.id.in_(changes.keys())
    ).order_by(Product.id).with_for_update().all()
    if len(rows) != len(changes):
        raise HTTPException(409, "A product is no longer listed. Review inventory again.")
    for product in rows:
        change = changes[product.id]
        if (change.expected_quantity != product.quantity or change.expected_price != product.price
                or change.expected_unit != product.unit):
            raise HTTPException(409, f"{product.name} changed. Review the latest stock and price.")
        if change.quantity is None and change.price is None:
            raise HTTPException(422, "Enter a quantity or price for every product.")
        step = 0.25 if product.unit.strip().lower() in {"kg", "l", "ltr", "liter", "litre"} else 1
        if change.quantity is not None and change.quantity % step:
            raise HTTPException(422, f"Check the selling unit for {product.name}.")
    for product in rows:
        change = changes[product.id]
        if change.quantity is not None:
            product.quantity = change.quantity
        if change.price is not None:
            product.price = change.price
    db.flush()
    result = [ProductOut.model_validate(row) for row in rows]
    db.commit()
    return result


@router.delete("/products/{product_id}")
def archive_product(product_id: int, shop_id: int = 1, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == shop_id).first()
    if not product: raise HTTPException(404, "Product not found")
    product.status = "archived"; db.commit(); return {"ok": True}

@router.get("/dashboard/summary")
def dashboard_summary(shop_id: int = 1, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    products = db.query(Product).filter(Product.shop_id == shop_id, Product.status == "active").all()
    today = datetime.now(INDIA).date()
    expiring = sum(1 for p in products if p.expiry_date and 0 <= (p.expiry_date - today).days <= 30)
    total_customers = db.query(func.count(Customer.id)).filter(Customer.shop_id == shop_id).scalar() or 0
    sales_count, sales_revenue = db.query(
        func.count(Transaction.id),
        func.coalesce(func.sum(Transaction.total_amount), 0),
    ).filter(Transaction.shop_id == shop_id, Transaction.status == "completed").one()
    waiting = db.query(func.count(PickupOrder.id)).filter(PickupOrder.shop_id == shop_id, PickupOrder.status == "placed").scalar() or 0
    ready = db.query(func.count(PickupOrder.id)).filter(PickupOrder.shop_id == shop_id, PickupOrder.status == "ready").scalar() or 0
    start = today - timedelta(days=6)
    lower = datetime.combine(start, time.min, INDIA).astimezone(timezone.utc)
    upper = datetime.combine(today + timedelta(days=1), time.min, INDIA).astimezone(timezone.utc)
    day = sales_date(db)
    sales = db.query(Transaction).filter(
        Transaction.shop_id == shop_id, Transaction.status == "completed",
        Transaction.purchased_at >= lower, Transaction.purchased_at < upper,
    )
    amounts = {str(d): float(total) for d, total in sales.with_entities(
        day, func.sum(Transaction.total_amount)).group_by(day)}
    weekly_units = {pid: float(qty) for pid, qty in sales.with_entities(
        Transaction.product_id, func.sum(Transaction.quantity)).group_by(Transaction.product_id)}
    sales_week = [{"date": stamp, "revenue": amounts.get(stamp, 0)}
                  for stamp in ((start + timedelta(days=i)).isoformat() for i in range(7))]
    return {"sales_week": sales_week, "weekly_units": weekly_units,
            "pickup_waiting": waiting, "pickup_ready": ready, "total_products": len(products), "total_units": sum((p.quantity or 0) for p in products), "expiring_soon": expiring,
            "unverified_products": db.query(func.count(AIAnalysis.id)).filter(AIAnalysis.shop_id == shop_id, AIAnalysis.status == "pending_review").scalar() or 0,
            "total_customers": total_customers, "total_sales": sales_count, "sales_revenue": float(sales_revenue)}

@router.get("/ai/analyses")
def list_analyses(shop_id: int = 1, pending: bool = False, db: Session = Depends(get_db), account: Account = Depends(require_staff)):
    require_shop_access(db, account, shop_id)
    query = db.query(AIAnalysis).filter(AIAnalysis.shop_id == shop_id)
    if pending:
        query = query.filter(AIAnalysis.status == "pending_review")
    rows = query.order_by(AIAnalysis.created_at.desc()).limit(50).all()
    return [{"id": r.id, "status": r.status, "created_at": r.created_at.isoformat(), "draft": r.result} for r in rows]

@router.get("/customers")
def list_customers(
    shop_id: int = 1, limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
    db: Session = Depends(get_db), account: Account = Depends(require_staff),
):
    require_shop_access(db, account, shop_id)
    rows = (db.query(Customer).filter(Customer.shop_id == shop_id)
            .order_by(Customer.full_name.asc(), Customer.id).offset(offset).limit(limit).all())
    return [{
        "id": row.id,
        "full_name": row.full_name,
        "email": row.email,
        "phone": row.phone,
        "created_at": row.created_at.isoformat(),
    } for row in rows]

@router.get("/transactions")
def list_transactions(
    shop_id: int = 1, limit: int = Query(100, ge=1, le=100), offset: int = Query(0, ge=0),
    db: Session = Depends(get_db), account: Account = Depends(require_staff),
):
    require_shop_access(db, account, shop_id)
    rows = (
        db.query(Transaction, Customer.full_name, Product.name)
        .join(Customer, (Transaction.customer_id == Customer.id) & (Transaction.shop_id == Customer.shop_id))
        .join(Product, (Transaction.product_id == Product.id) & (Transaction.shop_id == Product.shop_id))
        .filter(Transaction.shop_id == shop_id)
        .order_by(Transaction.purchased_at.desc(), Transaction.id.desc())
        .offset(offset).limit(limit)
        .all()
    )
    return [{
        "id": transaction.id,
        "transaction_ref": transaction.transaction_ref,
        "customer_name": customer_name,
        "product_name": product_name,
        "quantity": transaction.quantity,
        "unit_price": float(transaction.unit_price),
        "total_amount": float(transaction.total_amount),
        "payment_method": transaction.payment_method,
        "status": transaction.status,
        "purchased_at": transaction.purchased_at.isoformat(),
    } for transaction, customer_name, product_name in rows]
