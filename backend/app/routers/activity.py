from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Query
from sqlalchemy import DateTime, and_, cast, func, select

from ..models.entities import PickupOrder, Product, Shop, Transaction
from .tenants import Admin, DB

router = APIRouter(prefix="/api/v1/platform")
INDIA = timezone(timedelta(hours=5, minutes=30))


def sales_date(db: DB):
    if db.get_bind().dialect.name == "postgresql":
        return func.date(func.timezone("Asia/Kolkata", cast(Transaction.purchased_at, DateTime(timezone=True))))
    return func.date(Transaction.purchased_at, "+330 minutes")


@router.get("/activity")
def platform_activity(_account: Admin, db: DB, days: int = Query(30, ge=7, le=90)):
    """Report completed sales by Indian calendar day and the current pickup queue."""
    today = datetime.now(INDIA).date()
    start = today - timedelta(days=days - 1)
    before = start - timedelta(days=days)
    lower = datetime.combine(before, time.min, INDIA).astimezone(timezone.utc)
    upper = datetime.combine(today + timedelta(days=1), time.min, INDIA).astimezone(timezone.utc)
    day = sales_date(db)
    rows = db.execute(
        select(day, func.sum(Transaction.total_amount), func.count(Transaction.id))
        .where(Transaction.status == "completed", Transaction.purchased_at >= lower, Transaction.purchased_at < upper)
        .group_by(day)
    )
    by_day = {str(day): (amount, count) for day, amount, count in rows}
    previous_revenue = Decimal(0)
    sales = []
    for index in range(days * 2):
        day_key = (before + timedelta(days=index)).isoformat()
        amount, count = by_day.get(day_key, (Decimal(0), 0))
        if index < days:
            previous_revenue += amount
        else:
            sales.append({"date": day_key, "revenue": float(amount), "sales_count": count})

    pickup_rows = db.execute(
        select(Shop.id, Shop.name, Shop.city, PickupOrder.status, func.count(PickupOrder.id))
        .join(PickupOrder, PickupOrder.shop_id == Shop.id)
        .where(PickupOrder.status.in_(("placed", "ready")))
        .group_by(Shop.id, Shop.name, Shop.city, PickupOrder.status)
    )
    pickup_shops = {}
    for shop_id, name, city, status, count in pickup_rows:
        entry = pickup_shops.setdefault(shop_id, {"id": shop_id, "name": name, "city": city, "placed": 0, "ready": 0})
        entry[status] = count

    recent = db.execute(
        select(Transaction, Shop.name, Product.name)
        .join(Shop, Shop.id == Transaction.shop_id)
        .join(Product, and_(Product.id == Transaction.product_id, Product.shop_id == Transaction.shop_id))
        .order_by(Transaction.purchased_at.desc(), Transaction.id.desc())
        .limit(8)
    )
    return {
        "days": days,
        "sales": sales,
        "previous_revenue": float(previous_revenue),
        "pickup_shops": sorted(pickup_shops.values(), key=lambda shop: (-(shop["placed"] + shop["ready"]), shop["name"], shop["id"])),
        "transactions": [{
            "id": sale.id, "reference": sale.transaction_ref, "shop_id": sale.shop_id, "shop_name": shop,
            "product_name": product, "amount": float(sale.total_amount), "status": sale.status,
            "purchased_at": sale.purchased_at.isoformat(),
        } for sale, shop, product in recent],
    }
