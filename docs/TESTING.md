# Test Vyapaar

Choose the smallest check that covers a change. The type checks and JavaScript tests here leave the Android installation and APK unchanged. Run commands from the repository root unless a section gives a different working directory.

## Before testing

Use a disposable development environment with the [backend requirements](../backend/requirements.txt) and each client’s npm dependencies installed. Keep real provider credentials and production databases out of the test environment.

The Python settings loader reads `backend/.env` even when launched from another directory. A clean checkout without that file is the simplest choice. In particular, `payment_smoke.py` exercises photo upload. Leaving R2 configured can write a test object to a real bucket. An inherited `REQUIRE_POSTGRES=true` can also prevent a SQLite test from starting.

## Checks without a build

| Working directory | PowerShell command | Coverage |
| --- | --- | --- |
| `mobile` | `npm.cmd run typecheck` | TypeScript and native module interfaces |
| `mobile` | `node --experimental-strip-types --test tests/voice.test.mjs tests/productSearch.test.mjs` | Commands, language retention, readiness, misspellings, shop choice, quantities and basket restrictions |
| `admin` | `npx.cmd tsc --noEmit --incremental false` | Dashboard types. See [route type generation](../admin/README.md#check-or-publish-changes) for a fresh checkout. |
| Project root | `docker compose --env-file admin/.env.local config --quiet` | Compose configuration with the local files present |
| Project root | `docker compose -f docker-compose.yml -f docker-compose.search.yml config --quiet` | Optional search configuration |

The mobile tests use Node’s TypeScript stripping flag. Run them with a supported Node version from the [mobile setup](../mobile/README.md#develop-on-windows).

## Backend smoke tests

From `backend` with the virtual environment active, run the scripts individually. Each creates a temporary SQLite database and simulates its provider interactions.

```powershell
python tests/assistant_smoke.py
python tests/payment_smoke.py
python tests/native_payment_smoke.py
python tests/support_email_smoke.py
```

| Script | Key assertions |
| --- | --- |
| [assistant_smoke.py](../backend/tests/assistant_smoke.py) | Speech request formats, multilingual parsing, unavailable search service, catalog visibility, location, stock, privacy and ready notifications |
| [payment_smoke.py](../backend/tests/payment_smoke.py) | Account scope, draft verification, stock changes, checkout, payment links, callbacks and ledger |
| [native_payment_smoke.py](../backend/tests/native_payment_smoke.py) | Native payment sessions, interrupted attempts and provider reconciliation |
| [support_email_smoke.py](../backend/tests/support_email_smoke.py) | Contact ticket storage, SMTP notification content and invalid-email rejection using a fake SMTP server |

A warning about an unavailable Elasticsearch service is expected during the deliberate outage test. Check the final success message and exit status. A simulated payment test gives no evidence of settlement on a real provider account.

## Real Elasticsearch

Start [the local search node](../backend/README.md#local-elasticsearch) and verify `http://127.0.0.1:9200` responds. In `backend`, use a dedicated local test instance.

```powershell
$env:VYAPAAR_TEST_ELASTICSEARCH_URL = "http://127.0.0.1:9200"
try {
    python tests/assistant_smoke.py
} finally {
    Remove-Item Env:VYAPAAR_TEST_ELASTICSEARCH_URL -ErrorAction SilentlyContinue
}
```

The script creates a unique temporary index, checks fuzzy matching, shop scope and removal, then deletes the test index. Look for the Elasticsearch-specific success message in addition to the assistant test result.

## Tenant isolation

[tenant_smoke.py](../backend/tests/tenant_smoke.py) writes to a **running API**. Use a fresh test database for every run. Its fixtures include a fixed administrator, shops, customers, sales and test orders. Keep the server on loopback.

1. In a clean checkout without configured providers, open a terminal in `backend` with the virtual environment active. Choose a fresh filename. Start the disposable API.

   ```powershell
   $env:DATABASE_URL = "sqlite:///./tenant-test.db"
   $env:REQUIRE_POSTGRES = "false"
   python -m uvicorn app.main:app --host 127.0.0.1 --port 18048
   ```

2. Check [test health](http://127.0.0.1:18048/health). In another terminal in the same directory, activate the same environment and provision the fixture account. At the prompt enter the test-only password `test-auth-password-2026` used by the script.

   ```powershell
   $env:DATABASE_URL = "sqlite:///./tenant-test.db"
   $env:REQUIRE_POSTGRES = "false"
   python -m app.provision --role platform_admin --email admin@tenant-test.invalid --name "Test Admin"
   $env:VYAPAAR_TENANT_TEST_PORT = "18048"
   python tests/tenant_smoke.py
   ```

3. Confirm the assertions for cross-shop denial, membership revocation, concurrent checkout retries, receipt ownership and fulfillment. Stop the test server and close both shells to clear their environment overrides. Repeat on an isolated PostgreSQL database when changing locking or transactions.

## First pickup acceptance test

Use the [local shop example](../README.md#4-publish-a-test-product), a customer account and an assigned seller. Use two Android sessions for independent alerts. Make sure both clients use the same API origin. To isolate search results, use a test catalog with one public shop.

| Action | Expected result |
| --- | --- |
| Publish ten packs of Bath Soap at ₹80 each and save the shop pin. | The public catalog reports the product as available. The shop has coordinates. |
| Sign in as a customer and type “I need to buy a saop”. | The assistant proposes Bath Soap at ₹80 and asks for confirmation. The basket stays empty. |
| Decline once, repeat the request and accept. | One pack enters the basket. The assistant asks whether to add more. Inventory remains at 10. |
| Say or type “That’s all”. | The customer chooses a payment method. No order has been placed yet. |
| Choose payment on collection and place the order once. | A placed order appears. Available stock falls to 9. The seller can see the request. |
| Mark the order ready and confirm the customer’s code. | The customer sees ready status. An active monitor with permission can post an alert. |
| Complete handover and record cash. | The receipt shows completion. One ₹80 line appears under **Transactions**. Stock stays at 9. |

For the cancellation case, place a second order and cancel it before collection. The reservation should be restored without an extra completed sale.

## Device and service checks

- **Permissions** — Disable location and return to the app. Confirm the gate blocks entry until location and foreground access are restored. Deny the microphone and try a typed request. Deny notifications and refresh **Orders**.
- **Language** — Start a new basket with “मुझे साबुन चाहिए”. Confirm briefly in English. Verify that the assistant retains the initial spoken language and the customer still chooses payment.
- **Ambiguity** — Create two placed orders with the same customer name. Ask the seller assistant to mark one ready. Confirm that the seller must identify the order before changing status.
- **Network** — Interrupt a request and check the existing order before retrying. Compare the API schema with [the endpoint list](API.md). Test a shop without coordinates and verify that no distance is invented.
- **UPI sandbox** — Follow [Cashfree setup](../backend/README.md#cashfree-sandbox-and-native-upi). Verify a successful, interrupted and expired order. A paid pickup should reach handover without a second charge.

[Project home](../README.md) · [Troubleshooting](TROUBLESHOOTING.md)
