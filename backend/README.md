# Backend — FastAPI + AI orchestration

## Product search

The assistant uses [Elasticsearch fuzzy matching](https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-match-query) to find likely product names and brands, including swapped letters. It checks each candidate against current public listings, quantities, units, and basket contents in SQL. Exact matches take priority, followed by distance. If the index is missing or unavailable, the API checks the database directly.

Set `ELASTICSEARCH_URL` to your cluster's HTTPS endpoint and `ELASTICSEARCH_API_KEY` to the encoded API key in the **backend** environment. Use a dedicated index per deployment. The default is `vyapaar-products-v1`. Scope the key to that index with read, write, view_index_metadata, create_index and maintenance permissions. The API creates the mapping and [bulk indexes](https://www.elastic.co/docs/api/doc/elasticsearch/operation/operation-bulk) public product IDs, shop IDs and normalized names and brands at startup. It checks for changes every minute. Prices, quantities, account information and customer coordinates stay out of the index.

For a local Elasticsearch instance, run this from the project root.

```powershell
docker compose -f docker-compose.yml -f docker-compose.search.yml up -d elasticsearch
```

For a backend on the host, use `ELASTICSEARCH_URL=http://127.0.0.1:9200` with an empty API key. For the Compose API use both Compose files. This local service has no authentication. Keep it on loopback and use a secured HTTPS cluster for Render.

Run `python tests/assistant_smoke.py` from `backend` with `VYAPAAR_TEST_ELASTICSEARCH_URL=http://127.0.0.1:9200` to exercise a temporary index. Without this variable, tests run against isolated SQLite and simulate an Elasticsearch outage.

## Voice shopping

Deploy the API before installing the matching [Android app](../mobile/README.md#voice-shopping-and-pickup-alerts). Startup creates `pickup_locations` for shop pins and `pickup_languages` for the language of each voice order. The search checks shops with a confirmed pin for nearby matches. If no public shop has a pin yet, it can offer a product with `distance_km` set to `null`. The search endpoint does not store customer coordinates.

Set `GNANI_API_KEY` in the backend environment or secret manager and install the updated requirements. Keep the key out of the mobile bundle. The server uses [Gnani Prisma v3.0](https://docs.gnani.ai/api/STT/speech-to-text) with `indic-auto` on the first turn and [Timbre v3.0](https://docs.gnani.ai/api/TTS/tts-inference) with the Shivani voice. The first detected locale remains the response language for that basket, regardless of subsequent short answers. Checkout saves it with the order. Orders without a voice language use the existing English alerts.

The API forwards recorded clips and the text to speak, including shop names, pickup names and product details for spoken announcements, to Gnani. Vyapaar processes speech in memory. Keep request bodies out of deployment logs. Missing credentials disable speech with a 503 response. Typed input, manual ordering and notifications still work. Authenticated mobile speech requests are limited to 40 per account per minute per API process.

| Endpoint under `/api/v1` | Purpose |
|---|---|
| `PUT /shops/{shop_id}/pickup-location` | Assigned staff save latitude and longitude. Public pins appear in the storefront shop list. |
| `POST /assistant/transcribe` | Accepts up to 20 seconds of 16 kHz mono PCM16 little-endian audio as `application/octet-stream`. Returns `text` and `language`. Subsequent turns pass the pinned `language` query parameter. |
| `POST /assistant/speak` | Accepts JSON with `text` and an allowed `language`. Returns MP3 audio. |
| `POST /assistant/ready-name` | For shopkeepers, extracts a Latin-script pickup name from a local-language command when needed. The app requires an exact match and confirmation. |
| `POST /assistant/search` | Authenticated customers send text, coordinates and optionally a shop ID and basket lines. Returns one suggestion. Stock is reserved only by the existing checkout endpoint. |
| `GET /pickup/updates` | Mobile customers receive their own active orders. Shopkeepers receive placed orders for their current memberships. |
| `GET /storefront/me/orders/{order_id}` | Refreshes a single receipt for its owner. |

Configure server-side `GEMINI_API_KEY` and `GEMINI_MODEL` for free-form multilingual product requests and seller name transliteration. Gemini receives the utterance text without audio, coordinates or the order list. A local parser handles simple phrases such as “buy soap”, “मुझे साबुन चाहिए” and “500 ml milk” when no key is configured or the provider fails. The API checks products, prices, quantities, expiry, visibility and distance against the database. The model has no checkout or fulfillment actions.

Run `python backend/tests/assistant_smoke.py` with the backend dependencies and `httpx` installed. It uses a temporary SQLite database and mocked model responses.

## Cashfree sandbox and native UPI

In the Cashfree merchant dashboard switch to the sandbox environment and obtain the Payment Gateway sandbox App ID and Secret Key. Put these values only in the backend's private environment or secret manager:

```env
CASHFREE_MODE=sandbox
CASHFREE_CLIENT_ID=<sandbox-app-id>
CASHFREE_CLIENT_SECRET=<sandbox-secret-key>
CASHFREE_WEBHOOK_URL=https://YOUR_PUBLIC_HTTPS_BACKEND/api/v1/payments/cashfree/webhook
```

Deploy the backend changes and configure the sandbox Payment Gateway webhook with the same public HTTPS URL. Enable payment success, failure and pending events in the Cashfree dashboard. A webhook pointing to localhost cannot be reached by Cashfree. Restart the backend after changing its environment. Do not use production keys in sandbox or put either secret in the mobile app.

Enable Easy Split on the sandbox merchant account, create an active sandbox vendor and assign its vendor ID to the shop through the platform admin payment settings. The backend sends the entire order amount to that vendor as an order split and checks the returned split before opening checkout and verifying payment. Real settlement capability and vendor activation must be verified with Cashfree for the merchant account.

The Android client uses Cashfree's native UPI intent checkout. The backend creates a Cashfree order for the existing pickup and verifies order ID, provider ID, split, currency, amount and successful payment using the provider APIs. Authenticated webhooks only trigger a fresh verification. A failed or interrupted attempt remains pending while the order is payable. Cancellation and expiry restore stock only after Cashfree reports the order is terminated or expired and all attempts are terminal. Existing payment links continue on their original path.

The app must use the updated backend endpoint, and Cashfree must support the configured sandbox UPI test flow on the test device. Reopen the app, sign in and check the existing order after an interruption. If no compatible UPI app is installed, choose pay on collection or install an app. Run `python backend/tests/native_payment_smoke.py` and `python backend/tests/payment_smoke.py` for simulated backend checks.

The backend owns all business logic and AI credentials. Mobile/admin clients must call these endpoints rather than calling an AI provider directly.

## Key design choices
- Vision prompt requests conservative structured extraction.
- Analysis output is stored as a pending-review record.
- Product creation happens only after `/products/verify`.
- Confidence and review notes travel with the draft.
- No-key mode is explicitly marked `provider_mode=demo`.

## Local run
Copy `backend/.env.example` to `backend/.env` and configure the backend settings. The backend loads that file regardless of the launch directory. Process environment variables take precedence.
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

Pickup checkout uses catalog prices and atomically reserves stock. Repeating a request ID with the same basket and payment mode returns the original order. Cancelling an unpaid pickup releases its reservation. Completing a pickup records the sale in the shop's transaction ledger.

## Online payments with Cashfree

1. Enable [Cashfree Easy Split](https://www.cashfree.com/docs/api-reference/payments/latest/split/easy-split-overview) in your sandbox. Create or activate a vendor for each shop that will accept online payment. The shopkeeper supplies bank or KYC details through Cashfree.
2. Set `CASHFREE_MODE=sandbox`, `CASHFREE_CLIENT_ID`, and `CASHFREE_CLIENT_SECRET` on the backend. For ECS, store the client secret in Secrets Manager and add it to the container's secret references. Set the mode and client ID on the ECS task, or also reference them from Secrets Manager. Register and deploy the updated task definition once. The GitHub workflow copies the ECS service's current task settings when it changes the image.
3. Configure the Payment Link webhook in Cashfree at your API's HTTPS URL followed by `/api/v1/payments/cashfree/webhook`. You can set `CASHFREE_WEBHOOK_URL` to that URL to include it on each new payment link. The backend verifies webhook signatures and checks the link with Cashfree. It also checks pending links periodically so a missed webhook can recover.
4. Sign in as a platform admin on the management channel. Use that bearer token to send `PUT /api/v1/platform/shops/{shop_id}/payment-account` with `{"vendor_id":"YOUR_ACTIVATED_VENDOR_ID"}`. The endpoint checks that the vendor is active. A vendor can be assigned to one shop, and new orders use the vendor assigned to their shop.
5. Open the mobile storefront for that shop and use **Pay online**. Test a paid order, an expired or cancelled link, and a failed attempt before switching the backend to `CASHFREE_MODE=production` with approved live credentials and live vendors. Use a separate database for sandbox and production payment records.

Online checkout reserves stock for 30 minutes. Unpaid orders become available for fulfillment after an exact INR payment is confirmed. Stock is released when the provider confirms an unpaid link is closed and no payment attempt remains unresolved. Cashfree settles the shop's share according to its vendor schedule and fees. Confirm actual settlement in the Cashfree dashboard. Paid online orders require support for refunds. The app prevents a normal pickup cancellation from treating a paid order as unpaid.

The isolated payment smoke test uses a temporary SQLite database and a simulated provider. Run `python tests/payment_smoke.py` from this directory with `httpx` installed.
# Cloudflare R2 product photos

Set `R2_ENDPOINT` to your Cloudflare R2 S3 endpoint, `R2_BUCKET` to the Standard storage bucket name, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` to a bucket-scoped read/write token, and `R2_PUBLIC_URL` to its HTTPS public delivery URL. Keep credentials on the backend. Configure all five settings together.

When R2 is configured, the first photo sent for AI analysis is stored in R2 and attached to a newly verified product. It is displayed in the customer catalog after verification. Publicly accessible bucket objects can be viewed by anyone with their URL, including images submitted for analysis, so avoid sensitive photos. Products without a photo retain their illustration. Photos added without running analysis and editing an existing product's photo are not yet supported.

Existing databases receive the new `product_photos` table at backend startup through the existing metadata initialization. Images created before R2 was enabled are not automatically migrated. Abandoned analyses can leave unused objects in the bucket, so monitor storage and operation usage. Approved and abandoned photos share the same prefix, so a blanket lifecycle deletion rule would also remove approved photos.
