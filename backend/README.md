# Backend — FastAPI + AI orchestration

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
