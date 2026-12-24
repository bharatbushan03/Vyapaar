# Troubleshooting Vyapaar

Start with the API origin used by the failing client. A website can load while its API is unavailable. A healthy API can also be running an older set of routes.

## Connection checks

Run this PowerShell example against a local API. For a hosted client, replace the first line with the HTTPS origin from [mobile/backend.ts](../mobile/backend.ts) or the dashboard’s `NEXT_PUBLIC_API_URL`. Leave off `/api/v1`.

```powershell
$origin = "http://127.0.0.1:8000"
Invoke-RestMethod "$origin/health"
Invoke-RestMethod "$origin/api/v1/storefront/shops"
$routes = (Invoke-RestMethod "$origin/openapi.json").paths.PSObject.Properties.Name
$routes | Where-Object { $_ -match "/assistant/|/pickup/updates" }
```

Test the same health URL in the phone browser. On a physical phone, `127.0.0.1` points to the phone unless USB forwarding is set up.

| Symptom | What to check |
| --- | --- |
| **Network request failed** or **Can’t reach Vyapaar** | Verify the hostname resolves on the phone, HTTPS is valid and the network can reach the host. An old APK may still contain a retired hostname. |
| Health responds with HTTP 503 | Check the API’s database URI, PostgreSQL availability, TLS settings and network access from the API host. |
| A server wakes slowly | Allow the first request to finish. On the shop screen a notice appears after six seconds. After two minutes the catalog request stops and offers a retry. |
| Debug app cannot load JavaScript | Start Metro from `mobile`. Check `adb devices` and `adb reverse --list`. Port 8081 connects Metro. A separate mapping is needed for a local API. |
| Standalone app fails while debug works | Confirm the embedded HTTPS origin. The standalone app blocks cleartext HTTP. Reloading Metro affects the debug client only. |
| API is healthy but the app sees different data | Compare the public shop IDs from both clients. Verify the configured database and deployment revision before adding data. |

See [Android API connectivity](../mobile/README.md#connect-a-phone-to-the-api) for the local device and emulator settings.

## Sign-in and access

- **401** usually means the credentials are invalid or the session is missing, revoked or expired. Sign in again. Use `GET /api/v1/auth/me` to inspect the current account with its bearer token.
- **403** can mean the wrong role or channel. Use the management console for platform administration and the shopkeeper mobile app for fulfillment. Customer registration creates a customer account.
- **Shop not found** may reflect missing membership. Have a platform admin check **Shops → Shop settings** and confirm the selected shop ID.
- **Application pending** requires administrator approval. The approved shop starts hidden. Publish it separately.
- **Browser CORS error** requires comparing the exact dashboard origin with `API_CORS_ORIGINS` on the API. Match scheme, host and port. Update the browser’s API URL at build time if the request goes to the wrong server.

## Assistant search and speech

A generic `{"detail":"Not Found"}` for `POST /api/v1/assistant/search` usually means the API version or path is wrong. A product lookup can also return 404 with a specific stock or location message. Check the response body before changing inventory.

| Result | What to do |
| --- | --- |
| The schema omits assistant routes | Deploy the backend revision containing [the assistant router](../backend/app/routers/assistant.py) and [speech router](../backend/app/routers/speech.py). Check the API origin for a doubled `/api/v1`. Android can still search public listings on older servers. |
| “No in-stock match” | Check the spelling, requested amount, basket’s shop, selling unit, expiry and price. Try one product per request. A stock error does not trigger a wider search. |
| Distance unknown or pin pending | Save a storefront pin through the shopkeeper app. Check the public shop’s coordinates. A city name alone is insufficient to calculate distance. |
| Exact search works but a typo fails | Try “saop” for Bath Soap. Check `ELASTICSEARCH_URL`, index permissions and indexing logs. Allow a refresh cycle and run the [real search test](TESTING.md#real-elasticsearch). |
| Typed search works but speech fails | Verify microphone access, location, the native audio module, `GNANI_API_KEY` on the API and both speech routes. A 429 means the account hit the speech request limit. |
| Voice asks for clarification | Answer the current offer with yes or no. Give one product per request. For duplicate customer names, select the specific pickup before confirming. |

## Catalog and photos

1. Check `GET /api/v1/storefront/shops`. A hidden shop remains visible to its own staff in the console. A saved visibility choice overrides `STOREFRONT_SHOP_IDS`.
2. Compare inventory with `GET /api/v1/storefront/shops/{shop_id}/products`. Check verification, active status, price, expiry and stock. A sold-out product may still be listed with `available=false`.
3. For image errors, send one to three valid JPEG, PNG or WebP files. Check [upload limits](../backend/README.md#product-photos-and-ai-drafts) when the response is 413 or 415.
4. A demo analysis indicates missing Gemini configuration. If an illustration appears instead of a photo, check the five R2 settings and whether verification used a draft with an uploaded first image.

## Orders and payments

| Symptom | Recovery |
| --- | --- |
| Order submission timed out | Open **Orders** first. Reuse the same request UUID for a retry of an unchanged checkout. A fresh UUID can create another order. |
| Stock changed during checkout or editing | Refresh the shop, review available stock and adjust the quantity. Recheck items before submitting a changed order. |
| UPI is missing | Verify the active vendor and Cashfree server credentials, the shop’s `online_payments` flag and a compatible UPI app. |
| Payment pending after returning | Select **Check payment status** for the existing order. Check the server’s reconciliation activity and signed webhook delivery. Avoid collecting money again during investigation. |
| Seller cannot prepare an online order | An `awaiting_payment` order enters preparation only after payment verification. Check the customer receipt and payment record. |
| Paid order needs cancellation | Use the support and refund process. A regular pickup cancellation cannot undo a verified online payment. |
| Ready order has no alert | Check notification permission, the active session, connectivity and `GET /api/v1/pickup/updates`. Refresh **Orders**. Closing the Android task can stop polling. |
| Sales totals differ from pickup count | Check completed transaction lines, the reporting date range and India time. Placed and ready orders have yet to enter the sales ledger. |

When reporting a defect, include the client variant, API origin, screen, request path, HTTP status and a redacted message. Leave out passwords, bearer tokens, provider keys, customer details, raw audio and payment information.

[Project home](../README.md) · [API reference](API.md) · [Test plan](TESTING.md)
