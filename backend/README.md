# Vyapaar API

FastAPI serves the Android app and the management console. SQLAlchemy stores accounts, shop memberships, inventory, orders and completed sales. The API handles provider credentials, verifies prices and stock at checkout, and checks payment status with Cashfree.

[Local quick start](../README.md#run-a-local-shop) · [API reference](../docs/API.md) · [Test guide](../docs/TESTING.md) · [Render deployment](../docs/RENDER_DEPLOYMENT.md)

## Choose a database

Run Python commands from `backend/`. [Settings](app/config.py) loads `backend/.env` using an absolute path. Process environment variables take precedence. Relative SQLite and upload paths resolve from the current working directory.

| Environment | Configuration |
| --- | --- |
| Isolated local trial | With no overrides, defaults are `DATABASE_URL=sqlite:///./vyapaar.db` and `REQUIRE_POSTGRES=false`. |
| Existing local checkout | Inspect the configured database privately. To use a separate SQLite file, set both variables explicitly in each terminal. Disable integrations that would send test data to shared services. |
| Docker Compose or Render | Supply a PostgreSQL connection. Both configurations set `REQUIRE_POSTGRES=true` and refuse SQLite. |

The [environment template](.env.example) includes a placeholder PostgreSQL URL. Replace it before starting the API. An empty `DATABASE_URL` is invalid. Keep all actual credentials out of Git, screenshots, dashboard variables and Android bundles.

For PostgreSQL, a typical connection string looks like this.

```dotenv
DATABASE_URL=postgresql+psycopg://USER:ENCODED_PASSWORD@HOST:5432/DATABASE?sslmode=require
REQUIRE_POSTGRES=true
```

Use the host, port, database and username supplied by your provider. URL-encode special characters in credentials. For Supabase, see [connection options](https://supabase.com/docs/guides/database/connecting-to-postgres) for the session pooler. With PostgreSQL enforcement enabled, use `postgresql+psycopg://` or `postgresql://`. The [database guard](app/database.py) runs before the legacy `postgres://` alias is normalized.

### Start and upgrade

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

On startup, [the lifespan handler](app/main.py) creates missing tables and inserts **My Vyapaar Store** if the shop table is empty. PostgreSQL startup uses an advisory lock around this step. `GET /health` checks database connectivity with `SELECT 1`. It does not exercise the external providers.

For an existing PostgreSQL deployment, inspect the quantity columns before upgrading. Back up the database and apply [the fractional quantity migration](migrations/20261221_fractional_order_quantities.sql) once if the installation still uses whole quantities. It changes `pickup_items.quantity` and `transactions.quantity` to `numeric(12,3)`. Table creation alone leaves existing column types unchanged. The [deployment guide](../docs/RENDER_DEPLOYMENT.md#prepare-the-database) includes a verification query.

## Accounts and publishing

After startup, run [app.provision](app/provision.py) against the same database. Its password prompt accepts 12–128 characters. Substitute a real shop ID in the second example.

```powershell
.\.venv\Scripts\python.exe -m app.provision --role platform_admin --email admin@example.com --name "Platform Admin"
.\.venv\Scripts\python.exe -m app.provision --role shopkeeper --shop-id 1 --email seller@example.com --name "Shop Owner"
```

The second command is optional. Administrators can also [approve a shop application or grant membership](../admin/README.md#bring-a-shop-online). Use the console to add another assignment to an existing shopkeeper. Customers register through the app.

| Setting | Behavior |
| --- | --- |
| `API_CORS_ORIGINS` | Comma-separated browser origins. Defaults to `http://localhost:3000,http://localhost:8081`. Match the scheme, host and port exactly. |
| `DASHBOARD_URL` | Optional public management link returned by `GET /api/v1/auth/dashboard-url`. |
| `STOREFRONT_SHOP_IDS` | Comma-separated numeric shop IDs for stores without a visibility setting. **Vyapaar Demo Market** in Jammu is also visible by default. A saved `is_public` value wins. |
| `SHOPKEEPER_ACCESS_KEY` | Legacy entry in the template. Current authorization uses individual accounts and shop memberships. |

### Support ticket email notifications

The public contact form always saves requests as support tickets. To also receive an email for each request, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` and `SUPPORT_EMAIL_TO` in the backend environment, then restart the API. `SUPPORT_EMAIL_TO` is the inbox where notifications should arrive; `SMTP_FROM_EMAIL` must be an address accepted by your mail provider. Port 587 uses STARTTLS by default. Set `SMTP_USE_SSL=true` when your provider requires implicit TLS, commonly on port 465. Leave username and password blank only when your SMTP relay does not require authentication.

For Gmail, use `smtp.gmail.com`, port `587`, your Gmail address as the username and sender, and a Google App Password as `SMTP_PASSWORD` (not your regular account password). Keep these settings private in `backend/.env` locally or in the deployment platform's secret environment variables; never commit them. If SMTP is missing or sending fails, the ticket remains saved and the API logs the notification problem.

### Sample data

On a development **PostgreSQL** database, run `python -m app.seed_demo` with the project environment active after the API has initialized the tables. The [seed](app/seed_demo.py) targets **Vyapaar Demo Market** in Jammu. A fresh seed adds 120 products, 120 synthetic customers, 420 historical sale lines, 60 pickup orders and 16 draft analyses. It reuses recognized sample records on subsequent runs.

Sample customer rows do not create login credentials. Use the printed shop ID to assign a shopkeeper. Place a fresh customer order to test alerts, since the seller feed excludes historical demo orders.

## Product search

`POST /api/v1/assistant/search` interprets one requested item. The [assistant](app/routers/assistant.py) extracts the product, quantity and unit. Optional Gemini interpretation supports multilingual requests. The local parser recognizes common phrases, grocery aliases and quantities such as “two bars of soap” and “500 ml milk”.

The [search service](app/services/catalog_search.py) uses [Elasticsearch fuzzy matching](https://www.elastic.co/docs/reference/query-languages/query-dsl/query-dsl-match-query) to find likely names and brands. Exact terms rank ahead of corrections, followed by distance. The API rechecks public visibility, product eligibility, requested units and remaining stock including basket quantities. If Elasticsearch is missing, unavailable or returns no usable match, the API can check the SQL catalog directly.

| Setting | Value |
| --- | --- |
| `ELASTICSEARCH_URL` | Cluster HTTPS endpoint. Leave unset to use database matching alone. |
| `ELASTICSEARCH_API_KEY` | Encoded API key kept on the backend. Use a dedicated index and permissions for reading, writing, checking metadata, creating the index and refreshing bulk writes. |
| `ELASTICSEARCH_INDEX` | Defaults to `vyapaar-products-v1`. Use different names across environments. |

The background task takes a snapshot of verified, public catalog products at startup, then checks for changes about once a minute. It sends product IDs, shop IDs and normalized name and brand terms in [bulk requests](https://www.elastic.co/docs/api/doc/elasticsearch/operation/operation-bulk). The task keeps its comparison snapshot in memory. Recheck the index after an extended outage or a database restore. The database supplies live prices and availability.

### Local Elasticsearch

From the repository root, start the optional single-node service using [the search override](../docker-compose.search.yml).

```powershell
docker compose -f docker-compose.yml -f docker-compose.search.yml up -d elasticsearch
```

The base Compose file references `backend/.env`. Create that file from the template if needed. For a host API set `ELASTICSEARCH_URL=http://127.0.0.1:9200` and leave the API key empty. For a containerized API, start `api` with the same two Compose files to use `http://elasticsearch:9200`. Restart the API after configuration changes.

This development node has authentication disabled and publishes its port only on loopback. Keep it local. Use a separate authenticated HTTPS service for hosted environments. See the [real search test](../docs/TESTING.md#real-elasticsearch).

## Voice shopping

| Setting | What it enables |
| --- | --- |
| `GNANI_API_KEY` | [Gnani speech client](app/services/gnani.py) for transcription and synthesis. Missing credentials produce HTTP 503 on speech requests. Typed product search remains available. |
| `GEMINI_API_KEY` | Product photo interpretation, optional shopping intent extraction and seller name transliteration. |
| `GEMINI_MODEL` | Defaults to `gemini-2.5-flash`. |

The server sends the first audio clip to Gnani Prisma `prisma-v3.0` with `indic-auto`. The mobile client fixes the returned language for the transaction. TTS uses `timbre-v3.0` with the Shivani voice. See [supported languages](../mobile/README.md#language-and-privacy) and the [speech endpoints](../docs/API.md#assistant-and-pickup-alerts).

The [speech router](app/routers/speech.py) allows 40 combined transcription and synthesis requests per account per minute per API process. Failed provider requests count. Audio is processed in memory. Exclude clips, transcripts, customer names and bearer tokens from diagnostic logs.

## Product photos and AI drafts

Upload one to three JPEG, PNG or WebP files using the `images` field and a `shop_id`. [The upload handler](app/routers/core.py) checks the declared format, verifies the image and decodes it. Defaults are 12 MiB per file, 14 MiB total and 40 million pixels per image. `MAX_UPLOAD_MB` changes the per-file ceiling. The combined limit still applies.

The API saves an analysis for review. Without a Gemini key, the draft is labeled `provider_mode=demo`. A configured provider failure can return HTTP 502. Check the physical quantity, price, unit, batch and expiry before verification. Image evidence cannot establish hidden stock, exact weight or food safety.

| Storage | Behavior |
| --- | --- |
| Local | `UPLOAD_DIR` defaults to `./storage`. Successful local analysis keeps the files there. The app uses an illustration when a product has no public photo URL. |
| Cloudflare R2 | Set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_PUBLIC_URL` together. The API uploads the first photo, removes local copies and associates the object with a product when the draft is verified. |

Use a bucket-scoped credential and an HTTPS public delivery origin. A public object can be fetched by URL even before verification. Avoid sensitive images. Existing local files are not copied automatically. Check abandoned analyses against approved product references before cleaning up objects under `products/`.

## Cashfree sandbox and native UPI

Pay on collection works without Cashfree. Set up sandbox payments only for a shop that needs online checkout.

1. Choose the sandbox environment in the Cashfree merchant dashboard. Set `CASHFREE_MODE=sandbox` on the API, use the Payment Gateway App ID for `CASHFREE_CLIENT_ID` and the Secret Key for `CASHFREE_CLIENT_SECRET`. Keep sandbox and live records in separate databases.
2. Set `CASHFREE_WEBHOOK_URL` to the public HTTPS API origin followed by `/api/v1/payments/cashfree/webhook`. Register the endpoint with Cashfree. The API verifies the signature and queries the provider before changing an order.
3. Enable [Cashfree Easy Split](https://www.cashfree.com/docs/api-reference/payments/latest/split/easy-split-overview) and activate a vendor. As a platform admin, send `PUT /api/v1/platform/shops/{shop_id}/payment-account` with `{"vendor_id":"YOUR_ACTIVE_VENDOR_ID"}`. One vendor can be assigned to one shop.
4. Verify `online_payments` for the shop. Test a sandbox checkout, an interrupted attempt, cancellation and expiry. Verify the provider record, customer receipt, seller queue, stock and ledger.

New UPI payments use a native session. Existing payment links continue on their original path. The payment window is 30 minutes. Provider confirmation can take longer. The API checks pending payments about once a minute while the process is running. A pending attempt alone does not release stock.

For a paid order, the seller completes the pickup without taking another payment. Refunds need a separate support process. See [payment recovery](../docs/TROUBLESHOOTING.md#orders-and-payments) and [the order lifecycle](../docs/ARCHITECTURE.md#order-states).

[Project home](../README.md) · [Endpoint examples](../docs/API.md) · [Tests](../docs/TESTING.md)
