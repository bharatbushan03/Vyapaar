"""Append an isolated synthetic retail dataset to the configured PostgreSQL database."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from random import Random
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import func, select, text

from .database import SessionLocal, engine
from .models.entities import AIAnalysis, Customer, PickupItem, PickupOrder, Product, Shop, Transaction
from .routers.tenants import DEMO_CITY, DEMO_STORE

CATALOG = {
    "Produce": ("Fresh Market", "500 g", 26, "Vine Tomatoes|Baby Spinach|Red Onions|English Cucumber|Carrots|Sweet Corn|Green Beans|Cauliflower|Green Capsicum|Baby Potatoes|Beetroot|Fresh Ginger|Green Chillies|Fresh Coriander|Button Mushrooms"),
    "Fruit": ("Orchard Lane", "500 g", 49, "Kashmiri Apples|Nagpur Oranges|Robusta Bananas|Red Grapes|Guava|Papaya|Sweet Lime|Pomegranate|Pear|Pineapple|Mosambi|Watermelon|Kiwi|Dragon Fruit|Strawberries"),
    "Pantry": ("Jammu Staples", "1 kg pack", 75, "Basmati Rice|Whole Wheat Atta|Toor Dal|Masoor Dal|Chana Dal|Moong Dal|Rajma|Black Chana|White Chana|Poha|Dalia|Idli Rice|Semolina|Besan|Rolled Oats"),
    "Dairy & Eggs": ("Valley Dairy", "1 pack", 32, "Toned Milk|Whole Milk|Farm Eggs|Greek Yogurt|Set Curd|Fresh Paneer|Salted Butter|Buttermilk|Fresh Cream|Lassi|Cheddar Slices|Mozzarella|Hung Curd|Cow Ghee|Flavoured Milk"),
    "Spices": ("Saffron Road", "100 g pack", 39, "Kashmiri Chilli Powder|Turmeric Powder|Coriander Powder|Cumin Seeds|Garam Masala|Black Pepper|Mustard Seeds|Fennel Seeds|Carom Seeds|Dalchini|Chaat Masala|Pav Bhaji Masala|Kasuri Methi|Fenugreek Seeds|Amchur Powder"),
    "Bakery & Snacks": ("Neighbourhood Bakes", "1 pack", 32, "Whole Wheat Bread|Pav Buns|Butter Cookies|Jeera Biscuits|Cream Crackers|Roasted Makhana|Banana Chips|Masala Peanuts|Aloo Bhujia|Multigrain Crackers|Breadsticks|Oat Cookies|Corn Chips|Tea Rusk|Butter Khari"),
    "Drinks": ("Daybreak", "1 bottle or pack", 30, "Ginger Chai|Assam Tea|Green Tea|Instant Coffee|Lemonade|Coconut Water|Mango Drink|Apple Juice|Jeera Soda|Sparkling Water|Mineral Water|Badam Drink|Rose Sharbat|Black Tea|Lemon Iced Tea"),
    "Household": ("Everyday Home", "1 pack", 42, "Dishwashing Bar|Laundry Powder|Floor Cleaner|Kitchen Towels|Paper Napkins|Hand Wash|Bath Soap|Scrub Pads|Garbage Bags|Aluminium Foil|Food Wrap|Cleaning Cloths|Incense Sticks|Matchboxes|Reusable Grocery Bag"),
}
FIRST_NAMES = ("Aarav", "Aditi", "Aman", "Ananya", "Arjun", "Diya", "Ishaan", "Maya", "Meera", "Neha", "Riya", "Vikram")
LAST_NAMES = ("Bhat", "Das", "Gupta", "Joshi", "Kaur", "Khan", "Kapoor", "Mehta", "Raina", "Sharma")


def seed():
    if engine.dialect.name != "postgresql":
        raise SystemExit("The demo seed requires the configured PostgreSQL database.")
    rng = Random(621)
    now = datetime.now(timezone.utc)
    today = now.date()
    with SessionLocal.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(689433123)"))
        shop = db.execute(select(Shop).where(Shop.name == DEMO_STORE, Shop.city == DEMO_CITY)).scalar_one_or_none()
        if shop is None:
            shop = Shop(name=DEMO_STORE, city=DEMO_CITY)
            db.add(shop)
            db.flush()

        products_by_code = {p.barcode: p for p in db.scalars(select(Product).where(Product.shop_id == shop.id))}
        products = []
        for category, (brand, unit, base, names) in CATALOG.items():
            for item_index, name in enumerate(names.split("|")):
                code = f"VY-DEMO-{len(products) + 1:03d}"
                expires = category in {"Produce", "Fruit", "Dairy & Eggs", "Bakery & Snacks"}
                product = products_by_code.get(code)
                if product is None:
                    product = Product(
                        shop_id=shop.id, name=name, brand=brand, category=category, unit=unit, barcode=code,
                        batch_number=f"VY-{category[:2].upper()}-{item_index + 1:03d}",
                        price=float(base + rng.randint(3, 145)), quantity=0 if item_index == 13 else (
                            rng.randint(1, 5) if item_index == 14 else rng.randint(20, 160)
                        ),
                        verified=True, status="active",
                        expiry_date=today + timedelta(days=rng.randint(4, 70)) if expires else None,
                        created_at=now.replace(tzinfo=None) - timedelta(days=rng.randint(1, 85)),
                    )
                    db.add(product)
                products.append(product)
        db.flush()

        customer_ids = set(db.scalars(select(Customer.id).where(Customer.shop_id == shop.id)))
        customers = []
        for index, (first, last) in enumerate((f, l) for f in FIRST_NAMES for l in LAST_NAMES):
            customer_id = 710_000_001 + index
            customers.append(customer_id)
            if customer_id not in customer_ids:
                db.add(Customer(id=customer_id, shop_id=shop.id, full_name=f"{first} {last}",
                                email=f"demo.customer.{index + 1:03d}@example.invalid", phone=None,
                                created_at=now - timedelta(days=rng.randint(110, 180))))
        db.flush()

        sale_refs = set(db.scalars(select(Transaction.transaction_ref).where(Transaction.shop_id == shop.id)))
        for index in range(420):
            ref = f"VY-DEMO-{shop.id}-{index + 1:04d}"
            if ref in sale_refs:
                continue
            product = products[rng.randrange(len(products))]
            price = Decimal(str(product.price or 0)).quantize(Decimal("0.01"))
            quantity = rng.randint(1, 5)
            db.add(Transaction(
                id=720_000_001 + index, shop_id=shop.id, customer_id=rng.choice(customers), product_id=product.id,
                transaction_ref=ref, quantity=quantity, unit_price=price, total_amount=price * quantity,
                payment_method=rng.choice(("cash", "upi", "card")), status="completed",
                purchased_at=now - timedelta(hours=rng.randint(2, 110 * 24)),
            ))

        existing_orders = set(db.scalars(select(PickupOrder.id).where(PickupOrder.shop_id == shop.id)))
        for index in range(60):
            order_id = str(uuid5(NAMESPACE_URL, f"vyapaar/demo/{shop.id}/order/{index}"))
            if order_id in existing_orders:
                continue
            status = "placed" if index < 8 else "ready" if index < 15 else "cancelled" if index < 19 else "completed"
            order = PickupOrder(
                id=order_id, shop_id=shop.id, request_id=order_id, status=status, total=Decimal("0.00"),
                customer_name=f"{FIRST_NAMES[index % len(FIRST_NAMES)]} {LAST_NAMES[index % len(LAST_NAMES)]}",
                created_at=now - timedelta(hours=index * 8 + 1),
            )
            db.add(order)
            db.flush()
            eligible = [product for product in products if (product.quantity or 0) >= 5]
            for product in rng.sample(eligible, 2 + index % 3):
                quantity = rng.randint(1, 3)
                price = Decimal(str(product.price or 0)).quantize(Decimal("0.01"))
                order.total += price * quantity
                if status in {"placed", "ready"}:
                    product.quantity -= quantity
                db.add(PickupItem(order_id=order_id, product_id=product.id, name=product.name,
                                  quantity=quantity, unit_price=price))

        seeded_drafts = {record.result.get("demo_ref") for record in db.scalars(
            select(AIAnalysis).where(AIAnalysis.shop_id == shop.id)
        )}
        for index, product in enumerate(products[:16]):
            ref = f"VY-DEMO-DRAFT-{index + 1:02d}"
            if ref not in seeded_drafts:
                db.add(AIAnalysis(shop_id=shop.id, image_paths=[], result={
                    "demo_ref": ref, "name": product.name, "brand": product.brand,
                    "category": product.category, "unit": product.unit, "price": product.price,
                    "review_notes": ["Example draft for shopkeeper review."],
                }, status="pending_review" if index < 7 else "verified",
                    created_at=now.replace(tzinfo=None) - timedelta(hours=index + 1)))
        db.flush()
        for entity in (Product, Customer, Transaction, PickupOrder, AIAnalysis):
            total = db.scalar(select(func.count()).select_from(entity).where(entity.shop_id == shop.id))
            print(f"{entity.__name__}: {total}")
        print(f"Demo shop ID: {shop.id}")


if __name__ == "__main__":
    seed()
