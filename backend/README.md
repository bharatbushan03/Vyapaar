# Backend — FastAPI + AI orchestration

The backend owns all business logic and AI credentials. Mobile/admin clients must call these endpoints rather than calling an AI provider directly.

## Key design choices
- Vision prompt requests conservative structured extraction.
- Analysis output is stored as a pending-review record.
- Product creation happens only after `/products/verify`.
- Confidence and review notes travel with the draft.
- No-key mode is explicitly marked `provider_mode=demo`.

## Local run
```bash
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
Open `/docs` for interactive API documentation.

For live image analysis, set `GEMINI_API_KEY` to a key from [Google AI Studio](https://aistudio.google.com/apikey). The optional `GEMINI_MODEL` setting defaults to `gemini-2.5-flash`. Without a key, analysis returns an explicitly labeled demo draft.

## Upload limits

The API accepts up to three JPEG, PNG, or WebP images. The default limit is 12 MiB per image, 14 MiB combined, and 40 megapixels per image.

## Sample cURL
```bash
curl -X POST http://localhost:8000/api/v1/ai/analyze-product \
  -F 'shop_id=1' -F 'images=@front.jpg' -F 'images=@back.jpg'
```

## Important
The mobile catalog lists shops published in management settings. The demo shop and `STOREFRONT_SHOP_IDS` are publishing defaults for shops without settings. Shop management requires an individual staff session and shop membership. Platform admins can manage every shop. Customer checkout and order history require a customer mobile session. Seller fulfillment requires a shopkeeper mobile session in the same shop.

Pickup checkout uses catalog prices and atomically reserves stock. Repeating a request ID with the same basket returns the original order. Cancelling a pickup releases its reservation. Payment is collected at pickup and completion records the sale in the shop's transaction ledger.
