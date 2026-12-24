# Vyapaar — AI-powered operations platform for Indian MSMEs

Vyapaar is a modular MVP with four components:

1. **Mobile app** (React Native for Android) for customer shopping and seller fulfillment. Customers order for pickup and can pay in the app through Cashfree checkout when their shop is enabled. Shopkeepers manage inventory, prepare orders, and record payments collected at pickup.
2. **Web app** (Next.js) for management. Platform admins monitor and manage all shops. Shopkeepers manage their assigned shops.
3. **Backend** (FastAPI) with individual accounts, enforced shop memberships, a mobile catalog, and transactional pickup orders.
4. **Database and storage** (PostgreSQL and file storage) for shops, products, AI drafts, customers, counter sales, and pickup orders.

The vision model is called only from the backend. Frontends upload images to `/api/v1/ai/analyze-product`; the backend sends them to a configured multimodal provider and returns a **draft**, not an automatically approved product.

> Important product truth: photos can help identify a product, read visible labels, estimate visible count and assess visible packaging condition. A photo cannot reliably establish hidden stock quantity, exact weight, internal quality, food safety, or an expiry date that is not legible. Those fields are returned as unknown/estimated with confidence and must be verified by the shopkeeper. Never use visual appearance as a food-safety certification.

## Repository layout

```text
vyapaar/
├── backend/       FastAPI API, AI service, SQLAlchemy models and .env.example
├── mobile/        React Native Android app
├── admin/         Next.js admin dashboard
├── docs/          architecture and API notes
└── docker-compose.yml
```

## Quick start (Docker)

Requirements: Docker Desktop / Docker Engine and Compose.

```bash
cp backend/.env.example backend/.env
cp admin/.env.example admin/.env.local
# Configure DATABASE_URL and optional GEMINI_API_KEY in backend/.env.
docker compose --env-file admin/.env.local up --build
```

Services:
- API: http://localhost:8000
- Swagger: http://localhost:8000/docs
- Management console: http://localhost:3000
- Database: your Supabase project (external to Docker Compose)

Build and install the Android APK using the [mobile guide](mobile/README.md). The mobile app uses the Render backend. Deploy the updated API and [set shop pickup pins](mobile/README.md#voice-shopping-and-pickup-alerts) to enable nearby voice shopping and pickup alerts.

## Populate the demo storefront

After the API has started against the configured PostgreSQL database, run:

```sh
docker compose --env-file admin/.env.local exec -T api python -m app.seed_demo
```

The seed creates **Vyapaar Demo Market** with 120 products, 120 synthetic customer records, 420 historical sales, 60 sample pickup orders, and 16 AI drafts. Repeating it skips records already present. Use the demo store in the storefront or choose it in the shopkeeper workspace. To publish another shop, add its ID to backend-only `STOREFRONT_SHOP_IDS`.

## Create platform and shopkeeper accounts

Provision the first platform admin through the backend. The command prompts for an initial password of at least 12 characters.

```sh
docker compose --env-file admin/.env.local exec api python -m app.provision --role platform_admin --email admin@example.com --name "Platform Admin"
```

Sign in at the management console. Use **Shops** to create or open a shop. Use **Shop settings** to grant shopkeeper access. Existing shopkeepers can be assigned to multiple shops. Revoking an assignment takes effect on the next API request. Customers create their own accounts in the mobile app.

## Deploy on AWS

See the [AWS deployment guide](docs/AWS_DEPLOYMENT.md) for a private ECS Fargate deployment. This pilot uses app-managed accounts and requires private network access while public release controls are being prepared.

## Deploy the API on Render

See the [Render deployment guide](docs/RENDER_DEPLOYMENT.md) for the Blueprint,
database migration, environment settings and mobile API URL cutover.

## Run backend without Docker

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

If `DATABASE_URL` is unset, the API uses a local SQLite database for quick development. PostgreSQL is recommended for deployment.

## Use Supabase PostgreSQL

1. In Supabase, open **Project Settings → Database → Connection string** and select the **Session pooler** URI. The session pooler works for machines and hosts that cannot reach Supabase's direct IPv6 endpoint.
2. In the URI, replace the password placeholder with your database password. URL-encode special characters in the password (for example, `@` as `%40`).
3. Set `DATABASE_URL` in `backend/.env` to the URI, adding the SQLAlchemy psycopg driver and SSL mode. For example:

   ```env
   DATABASE_URL=postgresql+psycopg://postgres.<project-ref>:<encoded-password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```

   If Supabase gives you a URI beginning with `postgres://` or `postgresql://`, the backend automatically switches it to the installed `psycopg` driver. Keep `?sslmode=require`.
4. Restart the API (`docker compose --env-file admin/.env.local up --build api`) or restart your local backend process. On startup, the backend creates the application tables if needed.
5. Check `http://localhost:8000/health`. It now runs `SELECT 1` and reports `"database": "connected"` only when the configured database is reachable.

The `backend/.env` file is not committed; never paste your database password into source code or share it in chat. `DATABASE_URL` must be reachable from where the API runs. When using Docker Compose, the backend environment file is passed to the API container.

## Gemini API configuration

Create an API key in [Google AI Studio](https://aistudio.google.com/apikey) and add it to `backend/.env`:

```env
GEMINI_API_KEY=your_google_ai_studio_api_key
GEMINI_MODEL=gemini-2.5-flash
```

The key is used only by the backend and must not be added to either frontend. The backend sends product images to the Gemini API and returns a draft for owner review. If no key is configured, the endpoint returns a clearly marked demo draft; it does **not** pretend that image recognition occurred.

## Core product capture workflow

1. Shopkeeper opens **Add with AI** in the mobile app.
2. Captures 2–3 useful images: front/product name, barcode or back label, and expiry/batch label where applicable.
3. App uploads the images as multipart form data.
4. Backend stores the images, invokes the vision model, validates the structured response and saves an `AIAnalysis` record.
5. Backend returns a draft with per-field confidence and evidence notes.
6. Shopkeeper reviews/edits the draft and submits it to `/api/v1/products/verify`.
7. Only verified products become active inventory records.

## Main API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/api/v1/ai/analyze-product` | Upload 1–3 images and create AI draft |
| POST | `/api/v1/products/verify` | Owner verifies/corrects AI draft |
| GET | `/api/v1/products` | List inventory |
| GET | `/api/v1/products/{id}` | Product details |
| PATCH | `/api/v1/products/{id}` | Update product |
| DELETE | `/api/v1/products/{id}` | Archive product |
| GET | `/api/v1/dashboard/summary` | Dashboard metrics |
| GET | `/api/v1/ai/analyses` | Recent AI analysis records |

## Security and production checklist

This repository is a development MVP, not a production-certified commerce system. Before real customer or payment use:

- Implement production authentication (OAuth2/JWT), password reset, MFA for admins and role-based access on every shop-scoped endpoint.
- Add tenant isolation tests; never trust a `shop_id` supplied by a client without checking membership.
- Use private object storage with signed URLs, malware scanning, upload size/type limits and retention policies.
- Add migrations (Alembic), backups, observability, rate limits, audit logs and secrets management.
- Confirm tax, invoicing, refunds, returns, consent, and payment provider requirements before taking live payments.
- Validate AI output with deterministic rules; keep human approval mandatory for uncertain fields.
- Do not infer product safety, freshness, authenticity or exact quantity solely from images.

## Development status

The mobile app and API include individual accounts, shop membership checks, inventory capture and review, pickup fulfillment, and optional online payments. See the [backend payment setup](backend/README.md#online-payments-with-cashfree) before enabling it.
