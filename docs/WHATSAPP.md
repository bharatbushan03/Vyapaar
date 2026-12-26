# WhatsApp pickup ordering

Vyapaar prepares [WhatsApp Click-to-Chat](https://faq.whatsapp.com/5913398998672934) links. The person sharing chooses the recipient when needed and presses **Send**. There is no WhatsApp bot, delivery receipt, webhook or Cloud API subscription. The server never sends a message. Opening a chat does not reserve stock.

## Deployment

1. Back up the shop database. Install the updated `backend/requirements.txt`, including `phonenumberslite`. Run the existing FastAPI app with a database-owner connection. On startup the existing migration mechanism creates the two WhatsApp tables and adds missing pickup columns. For managed PostgreSQL, the equivalent [idempotent SQL](../backend/migrations/20261226_whatsapp.sql) can be applied before rolling out the API. Apply after the base tables exist. PostgreSQL row-level security is enabled on both new tables. Existing pickup orders default to `app`. No data backfill or database credentials in clients are needed.
2. Set `STOREFRONT_URL` on FastAPI to the public HTTPS **origin** serving the Next.js site, with no path or query. It falls back to `DASHBOARD_URL` and, for local development without required PostgreSQL, `http://localhost:3000`. Set `API_CORS_ORIGINS` to include that exact origin. On an existing Render service set these variables in the service environment and redeploy. Verify `GET /health` and the new routes under `/docs`.
3. Set `NEXT_PUBLIC_API_URL` at build time to the FastAPI origin without `/api/v1`. From `admin`, run `npm ci`, `npm run build` and deploy the dashboard. For Amplify set `AMPLIFY_STATIC_EXPORT=1` before the build and publish `admin/out`. Serve `/store` as `store.html` on static hosts. Preserve query strings and avoid rewriting this route to the management homepage. The interactive page fetches only from FastAPI. Review URLs carry a secret in the fragment. Do not install analytics that capture fragments or log request bodies or authorization headers.
4. Check the Android API origin in `mobile/backend.ts` and follow [the Android build guide](../mobile/README.md). Use the matching API, site and app deployment. Localhost links work only on that machine. For a phone demo use reachable HTTPS test origins and a separate demo database. Cashfree stays optional. Keep payment tests on a sandbox vendor.
5. Publish the shop. Sign in as an assigned shopkeeper. Enable **WhatsApp ordering** in **Shop** on Android or **Shop settings** in the dashboard. Save the international number including the plus sign and country code. Format validation does not establish ownership or WhatsApp registration. Verify it with the operator before sharing. Keep the switch off until that check is complete. Copy the storefront link and open it in a signed-out window.

## How a request works

The [API](API.md#whatsapp-ordering) snapshots prices and quantities for published, active products. Opening the draft creates no pickup, payment or stock change. Pending requests appear in the seller inbox immediately, including unsent drafts. Verify the incoming WhatsApp message and match its reference. A seller can decline, accept, or propose smaller quantities. Any party opening a review link signs in with their own existing account. Only the draft owner or an assigned shopkeeper can view the basket. The browser can reuse a valid signed-in seller session. Customer browser sessions stay in memory and may require sign-in again on reload.

The server stores only digests of opaque review tokens. The request expires after 24 hours or at pickup, whichever is earlier. Resharing replaces the corresponding link. Expired requests remain available in authenticated history but cannot be confirmed. The customer sees the latest prices and explicitly confirms a version. Concurrent retries converge on one order. The order and stock reservation commit together. A later price change requires seller review again. A shortage rolls back every line. Online orders use the existing Cashfree flow and cannot be marked ready until paid. Existing restrictions on cancelling paid orders still apply.

Dates are stored in UTC and displayed in Indian Standard Time. A pickup time is a requested time, not a capacity booking. Avoid sharing links, full messages or screenshots containing real customer data outside the intended chat. The customer message includes products, amounts, pickup time and a protected link. A customer name or phone from Vyapaar is shown only to the authorised shopkeeper on review. Sellers select the appropriate chat manually for replies.

## BIMTECH jury demo

Use two consenting demo accounts and a test WhatsApp conversation. The real-message steps below are manual. Automated checks must not contact real recipients.

1. **Seller** — Publish a stocked test shop. Set bread to 5 pieces at ₹40 and potatoes to 5 kg at ₹30. Show these starting quantities. Enable WhatsApp ordering and share the storefront link.
2. **Customer** — Open the storefront on a phone, browse signed out, add two loaves and 1 kg of potatoes, then sign in. Alternatively use the Android basket. Pick a one-hour pickup window. Prepare **Order via WhatsApp** and open WhatsApp. Show the estimate of ₹110 and the basket link. Press **Send** in the agreed test chat.
3. **Seller** — Show that inventory is still 5 and 5. Open the received link, sign in as the assigned shopkeeper and compare the reference and availability. Reduce bread to one, keep potatoes at 1 kg and choose **Propose quantities**. The revised total is ₹70. Open the prepared confirmation link in WhatsApp and press **Send** to the customer.
4. **Customer** — Open the reply link and sign in with the original buyer account. Review one loaf, 1 kg of potatoes, ₹70 and pickup time. Choose **Pay on collection**. Press **Confirm and reserve** once. Show the pickup code.
5. **Seller** — Refresh **Orders**. Point out the WhatsApp source, pickup time and the single order. Verify that bread and potatoes both show 4 remaining. Refresh the confirmation screen and show that no second reservation occurs.
6. **Seller** — Mark ready on Android. Prepare a ready message, check the recipient and send manually. Match the pickup code and complete with the collected payment method. Show the sales receipt. To demonstrate cancellation, use a second unpaid pickup, cancel once and refresh inventory. Completed or paid orders cannot be used to demonstrate a simple cancellation.

## Changed files

Paths are relative to the repository root.

| Area | Files |
| --- | --- |
| Backend setup | `backend/.env.example`, `backend/requirements.txt`, `backend/app/config.py`, `backend/app/main.py`, `render.yaml` |
| Data model and migration | `backend/app/models/entities.py`, `backend/app/models/whatsapp.py`, `backend/migrations/20261226_whatsapp.sql` |
| API and checkout | `backend/app/routers/storefront.py`, `backend/app/routers/whatsapp.py`, `backend/app/services/whatsapp.py` |
| Dashboard and storefront | `admin/app/layout.tsx`, `admin/app/workspace.tsx`, `admin/app/store/page.tsx`, `admin/app/store/store.tsx`, `admin/app/whatsapp.tsx`, `admin/app/whatsapp.css`, `admin/lib/api.ts`, `admin/lib/whatsapp.ts` |
| Mobile | `mobile/SellerHome.tsx`, `mobile/api.ts`, `mobile/market.tsx`, `mobile/workspace.tsx`, `mobile/WhatsApp.tsx`, `mobile/whatsappData.ts` |
| Automated tests | `backend/tests/whatsapp_smoke.py`, `mobile/tests/whatsapp.test.mjs` |
| Documentation | `README.md`, `docs/API.md`, `docs/WHATSAPP.md`, `mobile/README.md` |

## Verification

| Check | Result for this implementation |
| --- | --- |
| Backend | Passed the WhatsApp suite on isolated SQLite and PostgreSQL databases. Covered permissions, invalid and expired links, price changes, revisions, competing buyers, repeated confirmation, pickup, cancellation, online payment state and normal checkout. Reapplying the PostgreSQL migration succeeded. |
| Existing flows | Payment, native payment, seller and shopping assistant smoke tests passed. |
| Mobile | TypeScript and all 25 tests passed. The Android emulator displayed the basket, accepted a revised offer and showed a WhatsApp pickup receipt. The release APK passed signature verification. It uses the project's debug signing key for testing. Use your own release key for distribution. |
| Browser | The Next.js static export built. Separate browser sessions exercised the storefront, seller settings, disabled-store behaviour, inbox, revision, confirmation and status message. Confirming an older request preserved an edited basket. A simulated payment refresh updated the receipt. |
| Physical Android | A synthetic Click-to-Chat link opened WhatsApp's contact picker. No real message was sent. Recipient delivery and live payment remain unverified. |

From the repository root with backend dependencies installed, run these commands on isolated data.

```powershell
python backend/tests/whatsapp_smoke.py
python backend/tests/payment_smoke.py
python backend/tests/native_payment_smoke.py
python backend/tests/seller_smoke.py
python backend/tests/assistant_smoke.py
Set-Location mobile
npm.cmd run typecheck
node --experimental-strip-types --test tests/*.test.mjs
Set-Location ../admin
npm.cmd run build
```

The WhatsApp smoke suite creates a temporary SQLite database, exercises concurrent buyers and mocks online availability. For an isolated PostgreSQL run, call its `run(url)` only with a newly created empty disposable database. It inserts fixtures and must never target a deployed database. For an Android link check, open a synthetic basket on an approved test phone. Verify that WhatsApp opens and exit without pressing Send.
