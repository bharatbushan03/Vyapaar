# Deploy the API on Render

[render.yaml](../render.yaml) describes the FastAPI web service. The dashboard has its own [Amplify workflow](FRONTEND_CI.md), and Android uses [a separate origin setting](../mobile/backend.ts). Treat these as three independent releases.

## Prepare the database

Use a reachable PostgreSQL database and a current backup. For an existing installation, verify the backup can be restored and record the previous API revision, environment and public origin. Check pending payments before changing endpoints.

Startup creates missing tables. For an existing schema, run this read-only query in the target PostgreSQL database.

```sql
SELECT table_name, column_name, data_type, numeric_precision, numeric_scale
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('pickup_items', 'transactions')
  AND column_name = 'quantity'
ORDER BY table_name;
```

For a fresh database, start the service to create tables. For an older database with whole-unit columns, coordinate a maintenance window and apply [20261221_fractional_order_quantities.sql](../backend/migrations/20261221_fractional_order_quantities.sql) once before switching traffic to the updated API. Recheck that both existing columns report `numeric(12,3)`. Investigate partial or unexpected schemas before applying changes.

## Configure the service

1. Connect the intended repository and branch to Render. For a new service, use the root Blueprint. For an existing service, compare its configuration and selected commit with the Blueprint before creating another one.
2. Verify the Python runtime, `backend` root directory, `pip install -r requirements.txt` build command and `uvicorn app.main:app --host 0.0.0.0 --port $PORT` start command. The health check path is `/health`.
3. Set production or staging values in the service environment. Keep each environment’s database, index, payment accounts and credentials separate.
4. Deploy the intended revision. Check startup logs for dependency or database errors. Inspect `/openapi.json` after the service is healthy.

| Setting | How to choose it |
| --- | --- |
| `DATABASE_URL` | External PostgreSQL connection, including the provider’s TLS settings. The Blueprint enforces `REQUIRE_POSTGRES=true`. |
| `API_CORS_ORIGINS` | Exact dashboard origins separated by commas. Include scheme and port when applicable. |
| `DASHBOARD_URL` | HTTPS address shown to staff for the management console. |
| `GEMINI_API_KEY` and `GEMINI_MODEL` | Live product drafts and optional request interpretation. |
| `GNANI_API_KEY` | Server-side speech recognition and synthesis. |
| `ELASTICSEARCH_URL`, `ELASTICSEARCH_API_KEY` and `ELASTICSEARCH_INDEX` | A reachable authenticated HTTPS cluster and environment-specific index. The local Docker hostname is only available inside Compose. |
| All five `R2_*` values | Persistent public product photos. Review [photo handling](../backend/README.md#product-photos-and-ai-drafts) before enabling. |
| `CASHFREE_*` values | Start with a sandbox environment and an active vendor. Configure the callback at the public API origin. |

The Blueprint selects a free instance. [Render’s free service guide](https://render.com/docs/free) describes idle spin-down and ephemeral files. Index synchronization and payment reconciliation pause when the API sleeps. Choose a service with suitable uptime and persistent storage for continuous operation. Local uploads on another machine require a separate migration.

## Verify the deployed revision

Set the actual origins below. These checks read public health, catalog and schema data.

```powershell
$api = "https://YOUR-SERVICE.onrender.com"
$dashboard = "https://YOUR-DASHBOARD.example.com"
$health = Invoke-RestMethod "$api/health"
if ($health.service -ne "vyapaar-api" -or $health.database -ne "connected") {
    throw "Unexpected API or database health"
}
$paths = (Invoke-RestMethod "$api/openapi.json").paths.PSObject.Properties.Name
foreach ($path in @("/assistant/search", "/assistant/transcribe", "/assistant/speak", "/pickup/updates", "/payments/orders/{order_id}/native-session")) {
    if ("/api/v1$path" -notin $paths) { throw "Missing route $path" }
}
Invoke-RestMethod "$api/api/v1/storefront/shops"
curl.exe -i -X OPTIONS "$api/api/v1/auth/login" -H "Origin: $dashboard" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type,authorization"
```

The preflight should return the dashboard origin in `access-control-allow-origin`. A healthy database does not establish that speech, Elasticsearch, R2 or Cashfree is configured. Verify each enabled feature in staging using [the test plan](TESTING.md).

## Switch the clients

| Component | Change | Verify |
| --- | --- | --- |
| Dashboard | Set GitHub variable `NEXT_PUBLIC_API_URL` to the API origin and run the [dashboard deployment](FRONTEND_CI.md). | Inspect the login request URL and test an assigned shop. |
| Android debug | Update [mobile/backend.ts](../mobile/backend.ts) and reload Metro. | Compare catalog IDs on the device. Try an assistant query. |
| Android standalone | Include the new HTTPS origin in the next [standalone release](../mobile/README.md#checks-and-optional-builds). | Verify the installed version without Metro. Existing packages keep their old address. |
| Cashfree | Update `CASHFREE_WEBHOOK_URL` and the provider callback to the API origin plus `/api/v1/payments/cashfree/webhook`. | Reconcile a sandbox transaction and confirm seller visibility. |

Keep `/api/v1` off both client base URLs. If the service origin stays the same, a backend-only change can be released without changing either client’s URL. New native features still require a compatible Android package.

## Recover from a failed release

Pause the client cutover if health, route or ownership checks fail. Compare the running commit and environment with the last working revision. Roll back the API only after confirming schema compatibility. Avoid reversing a numeric migration if fractional orders have already been placed.

Keep one authoritative payment reconciliation path during cutover. Resolve outstanding attempts before retiring the old backend or switching provider environments. Confirm customer receipts, inventory and sales after recovery.

[Project home](../README.md) · [Configuration reference](../backend/README.md) · [Connection diagnostics](TROUBLESHOOTING.md)
