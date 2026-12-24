# Deploy the Vyapaar API on Render

The root `render.yaml` creates a Python web service, binds to Render's `PORT`,
and checks `/health`. It uses the free instance plan as a starting point.
Free instances can spin down when idle. Their local filesystem is temporary
and they are unsuitable for production workloads that require continuous
background processing. Cashfree reconciliation runs in the web process and
will pause while an instance is asleep. Webhooks and later requests can wake
it, but timely reconciliation is not guaranteed.

## Prepare the database

Keep the existing PostgreSQL database if you want to keep users, shops and
orders. Use its external connection string with SSL enabled. Never commit the
URL or send it to the mobile app. The Blueprint sets `REQUIRE_POSTGRES=true`
so it will not silently use a local SQLite file.

Before deploying these backend changes to an existing database, back up the
database and apply
[`20261221_fractional_order_quantities.sql`](../backend/migrations/20261221_fractional_order_quantities.sql)
once. The app creates new tables at startup, but it does not alter existing
column types. Coordinate the cutover with the running backend and finish or
reconcile pending payments before retiring it. Avoid running both backends
against the same payment webhook without a cutover plan.

## Create the service

1. Commit and push the intended code to a Git repository connected to Render.
2. In Render, create a Blueprint from the repository and select `render.yaml`.
3. Enter `DATABASE_URL` and `API_CORS_ORIGINS` when prompted. The latter is
   a comma-separated list of exact dashboard origins, for example
   `https://dashboard.example.com`. Add a local origin only if needed.
4. In the web service's Environment settings, add the optional variables from
   [`backend/.env.example`](../backend/.env.example) as appropriate. Add secrets
   directly in Render and do not commit `backend/.env`.
5. Deploy and visit `https://YOUR-SERVICE.onrender.com/health`. A healthy
   response reports `status: ok` and `database: connected`.

The mobile APK does not read environment variables from Render. Set
[`mobile/backend.ts`](../mobile/backend.ts) to the new HTTPS origin, without
`/api/v1`, and rebuild the APK. For the web dashboard, set
`NEXT_PUBLIC_API_URL` to the same origin and rebuild and redeploy the
dashboard. Configure `DASHBOARD_URL` on the backend with the dashboard's HTTPS
origin if shopkeepers should see a dashboard link.

## Assistant search

Deploy the backend with the assistant router included. Check that `/openapi.json` lists `/api/v1/assistant/search`. An unauthenticated POST with an empty JSON object should return HTTP 401. A generic HTTP 404 means the route is missing. Set the backend's `ELASTICSEARCH_URL` and `ELASTICSEARCH_API_KEY` for [Elasticsearch search](../backend/README.md#product-search). Configure `GNANI_API_KEY` separately for speech. Keep all keys on the server.

## Photos and AI

For persistent product photos, configure all five `R2_*` settings from
`backend/.env.example` on Render. The free Render filesystem is ephemeral.
Without R2, analysis photos written to local storage will be lost on restart
or redeploy. Existing local uploads are not copied automatically. Set
`GEMINI_API_KEY` if live AI analysis is wanted.

## Cashfree

For sandbox testing, set `CASHFREE_MODE=sandbox`, `CASHFREE_CLIENT_ID`,
`CASHFREE_CLIENT_SECRET`, and `CASHFREE_WEBHOOK_URL` to the **Render**
HTTPS origin followed by `/api/v1/payments/cashfree/webhook`. Update the
webhook in the Cashfree sandbox dashboard as well. Enable Easy Split and link
an active sandbox vendor to the shop. See
[`backend/README.md`](../backend/README.md) for payment testing and current
limitations. Confirm payment and settlement in the sandbox before switching
to production.

After the Render API, dashboard and rebuilt APK are verified, retire the old
AWS deployment separately. This repository change does not deploy or delete
cloud resources.
