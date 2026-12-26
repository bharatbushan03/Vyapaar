# Vyapaar

**[WhatsApp pickup ordering](docs/WHATSAPP.md)** is available in the Android basket and the responsive public storefront. Shopkeepers can switch it on in shop settings. Customers send a prepared message themselves, then confirm the shop’s final offer in Vyapaar. [API reference](docs/API.md#whatsapp-ordering) · [BIMTECH demo](docs/WHATSAPP.md#bimtech-jury-demo)

Vyapaar helps local shops sell groceries for pickup. Customers browse a shop’s catalog on Android, ask for items by voice or text, and choose how to pay. Shopkeepers manage stock and prepare orders. A web console lets shopkeepers and platform administrators manage shops and review sales.

**Start here** if you want to run a local shop. For an installed app, go straight to [shopping and pickup](mobile/README.md#shop-as-a-customer). For a failed request, use [troubleshooting](docs/TROUBLESHOOTING.md).

| Goal | Guide |
| --- | --- |
| Open a shop, invite a shopkeeper or publish a catalog | [Management console](admin/README.md) |
| Shop by voice, take orders or test on a phone | [Android app](mobile/README.md) |
| Configure PostgreSQL, search, AI, photos and payments | [Backend](backend/README.md) |
| Call an endpoint or inspect a response | [API reference](docs/API.md) |
| Understand roles, data flow and the order lifecycle | [Architecture](docs/ARCHITECTURE.md) |
| Verify a change or test a pickup | [Testing](docs/TESTING.md) |
| Release a component | [Render API](docs/RENDER_DEPLOYMENT.md) · [Amplify dashboard](docs/FRONTEND_CI.md) · [Private AWS alternative](docs/AWS_DEPLOYMENT.md) |
| Check feature coverage and remaining work | [Project status](docs/ROADMAP.md) |

## Run a local shop

Use Python 3.12, Node.js 22.11 or newer and npm. The steps below use PowerShell from the repository root. On macOS or Linux, use `python3`, `.venv/bin/python` and `npm` in place of the Windows commands.

Start with a fresh checkout for a local trial. The backend reads `backend/.env` if present. **Check the database target before creating accounts or sample data.** If you already have a configured checkout, follow [database selection](backend/README.md#choose-a-database) first.

### 1. Start the API

With no environment overrides or `backend/.env`, the API uses SQLite and creates `backend/vyapaar.db`. You can try inventory, typed search and pay-on-collection orders without provider credentials.

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Open [health](http://127.0.0.1:8000/health) and look for `"database":"connected"`. Startup creates missing tables and adds **My Vyapaar Store** if the database has no shops. The [interactive API](http://127.0.0.1:8000/docs) lists the routes in this running version.

### 2. Create the first administrator

Keep the API running. In a second terminal, start at the repository root and use the same database settings. The command prompts for a password of 12–128 characters. Run it once per new administrator.

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m app.provision --role platform_admin --email admin@example.com --name "Platform Admin"
```

Use a separate email for each role. Customers register in the Android app. The administrator grants shopkeeper access in the console.

### 3. Start the dashboard

In a third terminal at the repository root, run the following commands. The default browser API origin is `http://localhost:8000`. An existing `admin/.env.local` can change it.

```powershell
Set-Location admin
npm.cmd ci
npm.cmd run dev
```

Open [the management console](http://localhost:3000) and sign in with the administrator account. Use `localhost` consistently for the dashboard, since browser origins must match the API’s CORS list.

### 4. Publish a test product

1. In **Shops**, open **My Vyapaar Store**. In **Shop settings**, select **Publish to the mobile catalog** and then **Save settings**.
2. Use **Grant shop access** to create a shopkeeper with a separate email, name and password.
3. Open **Inventory → + Add inventory item**. Enter **Bath Soap**, set **Selling unit** to `1 pack`, **Price (₹)** to `80` and **Quantity in stock** to `10`. Select **Save product**.
4. Open [the public shops list](http://localhost:8000/api/v1/storefront/shops). Use the returned `id` in `/api/v1/storefront/shops/{shop_id}/products`. Confirm that Bath Soap has `available: true`.

The Android app uses the HTTPS origin in [mobile/backend.ts](mobile/backend.ts). A local dashboard and a phone can point at different databases. Follow [connect a phone](mobile/README.md#connect-a-phone-to-the-api) before testing the same shop on Android.

## Run with Docker Compose

[Compose](docker-compose.yml) runs the API and dashboard. Supply an external PostgreSQL database. For a new checkout, copy the example files once, then replace the example database URI in `backend/.env` with a working development connection.

```powershell
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path admin/.env.local)) { Copy-Item admin/.env.example admin/.env.local }
```

After editing the files, start the services from the repository root.

```powershell
docker compose --env-file admin/.env.local up --build
```

The default host ports are `8000` for the API and `3000` for the dashboard. Compose sets `REQUIRE_POSTGRES=true`. Use a database hostname reachable from the API container. The dashboard’s `NEXT_PUBLIC_API_URL` must be reachable from the **browser**.

Once the API is healthy, use the container for provisioning. The second command is optional and writes sample data to the configured PostgreSQL database.

```powershell
docker compose --env-file admin/.env.local exec api python -m app.provision --role platform_admin --email admin@example.com --name "Platform Admin"
docker compose --env-file admin/.env.local exec -T api python -m app.seed_demo
```

The seed creates **Vyapaar Demo Market** in Jammu and prints its shop ID. Grant access separately. See [sample data](backend/README.md#sample-data) for what it creates.

## How a pickup works

A customer can browse published catalogs before signing in. In **Shop by voice**, “I need to buy a soap” produces an offer with the shop, product and price. The customer confirms the item, can ask for more and chooses payment in **Basket**. An offer leaves stock unchanged. Checkout reserves it.

The shopkeeper prepares a placed order, marks it ready and completes it at handover. The customer can check **Orders** even if notifications are unavailable. Completion writes sales lines to the shop ledger. [Order states](docs/ARCHITECTURE.md#order-states) explain payment delays and cancellation.

## Repository guide

| Path | Responsibility |
| --- | --- |
| [mobile/](mobile/) | React Native Android app, Kotlin audio, location and pickup monitoring |
| [admin/](admin/) | Next.js management console and static export |
| [backend/app/](backend/app/) | FastAPI routes, SQLAlchemy models, access checks and integrations |
| [backend/migrations/](backend/migrations/) | SQL upgrades for existing databases |
| [backend/tests/](backend/tests/) and [mobile/tests/](mobile/tests/) | Backend smoke tests and mobile behavior tests |
| [render.yaml](render.yaml) and [.github/workflows/deploy.yml](.github/workflows/deploy.yml) | API hosting configuration and dashboard delivery |

This is a pilot application. The standalone Android package uses a debug signing key. Review [release readiness](docs/ROADMAP.md#before-a-public-release) before distributing it or taking live payments.
