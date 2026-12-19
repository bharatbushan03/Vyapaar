import base64
import json
from math import isfinite
import re
from datetime import date
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from ..config import settings

SYSTEM_PROMPT = """You are an inventory-assistance vision system for small shops. Inspect the supplied product photos and return ONLY valid JSON with keys: name, brand, category, quantity, unit, quality_note, expiry_date, batch_number, barcode, price, field_confidence, review_notes. Use ISO YYYY-MM-DD for expiry_date or null. Numeric quantity only when directly readable on package or countable with reasonable confidence; otherwise null. Do not guess expiry, price, hidden stock, net weight, product authenticity, food safety or internal quality. quality_note may describe visible packaging condition only and must explicitly say visual-only. Confidence values 0..1 for each field. Add review_notes for unreadable/ambiguous details and say owner verification is required. If several products appear, ask for one product per analysis in review_notes and identify the most prominent item. No markdown."""

def analyze_images(paths: list[Path]) -> dict:
    if not settings.gemini_api_key:
        return {
            "name": "", "brand": "", "category": "Uncategorised", "quantity": None,
            "unit": "pieces", "quality_note": "Not assessed — configure a Gemini API key.",
            "expiry_date": None, "batch_number": "", "barcode": "", "price": None,
            "field_confidence": {},
            "review_notes": ["DEMO MODE: no Gemini API key configured; no image recognition was performed.", "Shopkeeper must enter and verify all product details."],
            "provider_mode": "demo"
        }
    parts = [{"text": "Analyze these product images for an inventory draft. Return structured JSON only."}]
    for path in paths:
        data = base64.b64encode(path.read_bytes()).decode("utf-8")
        suffix = path.suffix.lower()
        mime = "image/png" if suffix == ".png" else "image/webp" if suffix == ".webp" else "image/jpeg"
        parts.append({"inlineData": {"mimeType": mime, "data": data}})
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{quote(settings.gemini_model, safe='')}:generateContent"
    )
    request = Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": settings.gemini_api_key},
        method="POST",
    )

    try:
        with urlopen(request, timeout=45) as response:
            result = json.loads(response.read())
        response_parts = result["candidates"][0]["content"]["parts"]
        raw = "".join(part["text"] for part in response_parts if not part.get("thought") and isinstance(part.get("text"), str))
        parsed = json.loads(raw)
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError):
        raise RuntimeError("Gemini returned no usable product draft.") from None
    if not isinstance(parsed, dict):
        raise RuntimeError("Gemini returned an invalid product draft.")
    for key in ("name", "brand", "category", "unit", "quality_note", "batch_number", "barcode"):
        value = parsed.get(key)
        parsed[key] = value if isinstance(value, str) else ""
    if not parsed["category"]:
        parsed["category"] = "Uncategorised"
    for key in ("quantity", "price"):
        value = parsed.get(key)
        try:
            number = float(value)
            parsed[key] = number if isfinite(number) and number >= 0 else None
        except (TypeError, ValueError, OverflowError):
            parsed[key] = None
    confidence = parsed.get("field_confidence")
    if not isinstance(confidence, dict):
        confidence = {}
    normalized_confidence = {}
    for key, value in confidence.items():
        try:
            number = float(value)
            if isfinite(number):
                normalized_confidence[str(key)] = min(1.0, max(0.0, number))
        except (TypeError, ValueError, OverflowError):
            continue
    parsed["field_confidence"] = normalized_confidence
    notes = parsed.get("review_notes")
    parsed["review_notes"] = [note for note in notes if isinstance(note, str)] if isinstance(notes, list) else []
    parsed["provider_mode"] = "gemini"
    # Defensive normalization: invalid dates and confidence values never crash inventory review.
    expiry_date = str(parsed.get("expiry_date") or "")
    try:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", expiry_date):
            raise ValueError
        date.fromisoformat(expiry_date)
    except ValueError:
        parsed["expiry_date"] = None
    fields = ("name", "brand", "category", "quantity", "unit", "quality_note", "expiry_date",
              "batch_number", "barcode", "price", "field_confidence", "review_notes", "provider_mode")
    return {field: parsed[field] for field in fields}
