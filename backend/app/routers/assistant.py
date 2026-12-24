"""Read-only shopping suggestions and session-scoped pickup updates."""
import math
import re
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..access import CUSTOMER, SELLER, SessionIdentity, require_customer, require_seller
from ..config import settings
from ..database import get_db, SessionLocal
from ..models.entities import PickupItem, PickupOrder, Product, Shop
from ..models.identity import Account, CustomerOrder, PickupLocation, ShopMembership
from ..services.gemini import generate_json
from ..services import catalog_search
from ..services.pickup_messages import pickup_message
from .storefront import CartLine, catalog_item, catalog_products, customer_orders, public_shops, quantity_step
from .tenants import LocationInput

router = APIRouter(prefix="/api/v1")
PROMPT = """Extract one grocery item from an utterance in Hindi, English, Marathi, Tamil, Telugu, Gujarati,
Punjabi, Bengali, Malayalam, Kannada or mixed Indian languages. Translate the product into English.
Return only {"item": "English product name including any brand", "quantity": 1, "unit": "count"}.
Preserve quantities and use kg or ltr for loose weight or volume (convert g and ml).
Use count for units/packs, default 1. Return {} for multiple requests, negatives or unrelated commands.
Never suggest a store, availability, a payment, an action or a substitute."""
ALIASES = {"sabun": "soap", "saboon": "soap", "sope": "soap", "doodh": "milk", "dudh": "milk", "dahi": "curd",
           "alu": "potato", "aloo": "potato", "anda": "egg", "ande": "egg", "chawal": "rice", "seb": "apple"}
NUMBERS = "zero one two three four five six seven eight nine ten".split()
LOCAL_ITEMS = {
    "soap": "साबुन साबण সাবান સાબુ ਸਾਬਣ சோப்பு సబ్బు ಸಾಬೂನು സോപ്പ്",
    "milk": "दूध দুধ દૂધ ਦੁੱਧ பால் పాలు ಹಾಲು പാൽ",
    "rice": "चावल तांदूळ চাল ચોખા ਚੌਲ அரிசி బియ్యం ಅಕ್ಕಿ അരി",
    "bread": "ब्रेड पाव পাউরুটি બ્રેડ ਬਰੈੱਡ பிரெட் బ్రెడ్ ಬ್ರೆಡ್ ബ്രെഡ്",
    "salt": "नमक मीठ লবণ મીઠું ਲੂਣ உப்பு ఉప్పు ಉಪ್ಪು ഉപ്പ്",
}
for english, names in LOCAL_ITEMS.items():
    ALIASES.update(dict.fromkeys(names.split(), english))
REQUEST_WORDS = set(("मुझे चाहिए खरीदना खरीदनी है चाहिये मला हवे हवा आहे पाहिजे আমাকে চাই লাগবে "
                     "મને જોઈએ છે ਮੈਨੂੰ ਚਾਹੀਦਾ ਹੈ எனக்கு வேண்டும் కావాలి నాకు ನನಗೆ ಬೇಕು എനിക്ക് വേണം "
                     "mujhe chahiye kharidna hai").split())
COUNTS = {"एक": 1, "एकच": 1, "दो": 2, "दोन": 2, "तीन": 3, "এক": 1, "দুই": 2,
          "એક": 1, "બે": 2, "ਇੱਕ": 1, "ਦੋ": 2, "ஒரு": 1, "இரண்டு": 2, "ఒక": 1, "రెండు": 2,
          "ಒಂದು": 1, "ಎರಡು": 2, "ഒരു": 1, "രണ്ട്": 2}
PREPARED = set("juice drink shake soda chip cookie biscuit jam sauce ketchup powder flour oil candy pickle syrup cake paste".split())


class Search(LocationInput):
    text: str = Field(min_length=1, max_length=250)
    shop_id: int | None = Field(default=None, gt=0)
    basket: list[CartLine] = Field(default_factory=list, max_length=25)


class RequestItem(BaseModel):
    item: str = Field(min_length=1, max_length=100)
    quantity: Decimal = Field(default=Decimal(1), gt=0, le=99, decimal_places=2, allow_inf_nan=False)
    unit: Literal["count", "kg", "ltr"] = "count"


def _interpret_locally(text: str) -> RequestItem:
    phrase = text.lower().strip(" .!?,।")
    tokens = [word for word in phrase.split() if word not in REQUEST_WORDS]
    if tokens and tokens[0] in COUNTS:
        tokens[0] = str(COUNTS[tokens[0]])
    phrase = " ".join(tokens)
    # A typo in a request verb shouldn't be interpreted as a brand.
    phrase = re.sub(r"^i (?:ne+d+|wnat) ", "i need ", phrase)
    phrase = re.sub(r"^i (?:need|want) (?:to )?(?:by|biy|bui|buyy) ", "buy ", phrase)
    phrase = re.sub(r"^(?:(?:please|can you|could you|i would like|i'd like|i need|i want|to|buy|get|add|find|me|some|a|an|also|more|and) )+", "", phrase)
    phrase = re.sub(r"^(?:bar|piece|pack) of ", "", phrase)
    phrase = re.sub(r" (?:please|to my (?:cart|basket))$", "", phrase)
    if re.search(r"\b(?:and|or|not|don't|cancel|pay)\b|[,;]", phrase):
        raise HTTPException(422, "Please name one item at a time.")
    first, _, rest = phrase.partition(" ")
    if first in NUMBERS:
        phrase = f"{NUMBERS.index(first)} {rest}"
    match = re.fullmatch(r"(?:(\d+(?:\.\d+)?)\s*(?:(kg|kilos?|kilograms?|litres?|liters?|ltr|l|grams?|g|ml|bars?|packs?|pieces?)\b\s*(?:of )?)?)?(.+)", phrase)
    if not match:
        raise HTTPException(422, "Please say the product name.")
    amount, unit, item = match.groups()
    quantity = Decimal(amount or "1")
    if unit in ("g", "gram", "grams", "ml"):
        quantity /= 1000
    measure = "kg" if unit and unit.startswith(("k", "g")) else "ltr" if unit and unit.startswith(("l", "m")) else "count"
    try:
        return RequestItem(item=item.strip(), quantity=quantity, unit=measure)
    except ValidationError:
        raise HTTPException(422, "Try a product name and a quantity up to 99.") from None


def interpret(text: str) -> RequestItem:
    local = None
    local_error = None
    try:
        local = _interpret_locally(text)
    except HTTPException as failure:
        local_error = failure

    # Known aliases and ordinary product names need no model round-trip.
    if local is not None and all(word.isascii() for word in words(local.item)):
        return local

    # Only the utterance goes to the model. Search, stock and prices come from the database.
    if settings.gemini_api_key:
        try:
            data = generate_json(PROMPT, [{"text": text}], timeout=6)
            if data:
                return RequestItem.model_validate(data)
        except (RuntimeError, ValidationError):
            pass
    if local is not None:
        return local
    if local_error is not None:
        raise local_error
    raise HTTPException(422, "Please say the product name.")


def words(text: str):
    # Keep combining vowel signs attached to native-script product names.
    tokens = re.findall(r"[\w\u0900-\u0d7f]+", text.lower())
    return {ALIASES.get(word, re.sub(r"oes$", "o", word).removesuffix("s") or word) for word in tokens}


def catalog_snapshot() -> catalog_search.Documents:
    public = public_shops().with_only_columns(Shop.id)
    query = catalog_products().where(Product.shop_id.in_(public)).with_only_columns(
        Product.id, Product.shop_id, Product.name, Product.brand)
    with SessionLocal() as db:
        return {pid: (shop_id, " ".join(sorted(words(name) | words(brand))))
                for pid, shop_id, name, brand in db.execute(query)}


class SellerPhrase(BaseModel):
    text: str = Field(min_length=1, max_length=250)


@router.post("/assistant/ready-name")
def ready_name(payload: SellerPhrase, db: Session = Depends(get_db), account: Account = Depends(require_seller)):
    """Transliterate a seller's spoken name for exact matching. No access to the order list."""
    db.rollback()
    if settings.gemini_api_key:
        try:
            output = generate_json(
                'Extract a person name ONLY from a clear affirmative statement that their pickup order is ready. '
                'Return {"name": "name in Latin script"} with the name exactly as spoken, transliterated. '
                'Return {} for questions, negations, uncertain, unrelated or multiple requests. Never invent a name.',
                [{"text": payload.text}], timeout=6)
            name = output.get("name")
            if isinstance(name, str) and re.fullmatch(r"[A-Za-z][A-Za-z .’'-]{0,99}", name.strip()):
                return {"name": name.strip()}
        except RuntimeError:
            pass
    return {"name": None}


def distance_km(a: LocationInput, b: PickupLocation):
    lat1, lat2 = math.radians(a.latitude), math.radians(b.latitude)
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(
        math.radians(b.longitude - a.longitude) / 2) ** 2
    return 12742 * math.asin(math.sqrt(min(1, h)))


@router.post("/assistant/search")
def search(payload: Search, db: Session = Depends(get_db), account: Account = Depends(require_customer)):
    db.rollback()  # Release the login query's connection while waiting for the model.
    request = interpret(payload.text)
    terms = words(ALIASES.get(request.item.lower(), request.item))
    if not terms or len(terms) > 12:
        raise HTTPException(422, "Say one product name, for example soap.")
    candidates = catalog_search.candidates(terms, payload.shop_id)
    shops = public_shops().add_columns(PickupLocation).outerjoin(PickupLocation, PickupLocation.shop_id == Shop.id)
    listings = db.execute(shops).all()
    have_pins = any(pin is not None for _, pin in listings)
    nearby = {shop.id: (distance_km(payload, pin) if pin else None, shop.name)
              for shop, pin in listings if (pin or not have_pins)
              and (payload.shop_id is None or shop.id == payload.shop_id)}
    if not nearby:
        raise HTTPException(404, "No pickup pin is available yet. Choose a shop manually on the map.")
    amounts = {line.product_id: line.quantity for line in payload.basket}
    query = catalog_products().where(Product.shop_id.in_(nearby.keys()), Product.quantity >= request.quantity)
    if candidates:
        offer = best_offer(db.scalars(query.where(Product.id.in_(candidates))), request, terms, nearby, amounts)
        if offer:
            return offer
    # Missing, stale or unavailable index. Recheck current inventory before reporting no match.
    offer = best_offer(db.scalars(query), request, terms, nearby, amounts)
    if offer:
        return offer
    where = "at your basket’s shop" if payload.shop_id else "at pickup shops"
    raise HTTPException(404, f"No in-stock match for that quantity {where}. Try another item or quantity.")


def best_offer(products, request: RequestItem, terms, nearby, amounts):
    best = None
    for product in products:
        name = words(product.name)
        cost = catalog_search.match_cost(terms, name, words(product.brand), PREPARED)
        if cost is None:
            continue
        step = quantity_step(product.unit)
        if request.unit != "count" and (step == 1 or (request.unit == "kg") != (product.unit.strip().lower() == "kg")):
            continue
        total = request.quantity + amounts.get(product.id, 0)
        if total > 99 or total % step or total > Decimal(str(product.quantity)):
            continue
        distance, shop_name = nearby[product.shop_id]
        rank = (cost, distance if distance is not None else math.inf, len(name), product.price, product.id)
        if best is None or rank < best[0]:
            best = rank, {"shop_id": product.shop_id, "shop_name": shop_name, "distance_km": distance,
                          "product": catalog_item(product), "quantity": float(request.quantity)}
    return best[1] if best else None


@router.get("/pickup/updates")
def pickup_updates(identity: SessionIdentity, response: Response, db: Session = Depends(get_db)):
    account, session = identity
    response.headers["Cache-Control"] = "no-store"
    if session.channel != "mobile" or account.role not in (CUSTOMER, SELLER):
        raise HTTPException(403, "Sign in on mobile.")
    if account.role == CUSTOMER:
        query = customer_orders(account.id).where(PickupOrder.status.in_(("placed", "awaiting_payment", "ready")))
    else:
        # Only actual customer orders, never demo history or unpaid online reservations.
        query = (select(PickupOrder).join(CustomerOrder, CustomerOrder.order_id == PickupOrder.id)
                 .join(ShopMembership, ShopMembership.shop_id == PickupOrder.shop_id)
                 .where(ShopMembership.account_id == account.id, PickupOrder.status == "placed"))
    orders = db.execute(query.add_columns(Shop.name).join(Shop, Shop.id == PickupOrder.shop_id)
                        .order_by(PickupOrder.created_at)).all()
    summaries = {}
    if orders and account.role == SELLER:
        for item in db.scalars(select(PickupItem).where(PickupItem.order_id.in_([o.id for o, _ in orders]))
                               .order_by(PickupItem.id)):
            summaries.setdefault(item.order_id, []).append(f"{float(item.quantity):g} × {item.name}")
    updates = []
    for order, shop in orders:
        items = ", ".join(summaries.get(order.id, []))
        language = order.voice.locale if order.voice else "en-IN"
        message = {}
        if account.role == SELLER or order.status == "ready":
            message = pickup_message(language, shop, order.customer_name, items, account.role == SELLER)
        updates.append({"id": order.id, "shop_id": order.shop_id, "shop_name": shop, "status": order.status,
                        "customer_name": order.customer_name, "items": items, "language": language, **message})
    return updates
