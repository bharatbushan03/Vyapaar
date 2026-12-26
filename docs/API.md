# HTTP API

The interactive [Swagger UI](http://127.0.0.1:8000/docs) and [OpenAPI schema](http://127.0.0.1:8000/openapi.json) describe the version running at a given origin. Compare the schema on your deployment with this guide if a route is missing.

Use `GET /health` at the origin. All other routes below start with **`/api/v1`**. For example, the catalog URL on a local API is `http://127.0.0.1:8000/api/v1/storefront/shops`. Send JSON unless a row specifies another format.

## Sessions

| Route | Access and behavior |
| --- | --- |
| `GET /auth/dashboard-url` | Public. Returns `url` or `null`. |
| `POST /auth/register` | Public. Supply `email`, `full_name` and `password`. Creates a customer and returns a mobile session with HTTP 201. |
| `POST /auth/shop-applications` | Public. Add `shop_name`, `shop_type`, `city`, `address`, `phone`, `latitude` and `longitude` to the registration fields. Mobile registration selects a map pin and derives the city/address. Approval saves the pin as the shop pickup location. Returns a pending application with HTTP 201. |
| `POST /auth/login` | Public. Email, password and channel determine the session. |
| `GET /auth/me` | Signed-in account. Returns ID, name, email and role. |
| `GET /auth/profile` | Customer. Returns contact details and profile completeness. |
| `PUT /auth/profile` | Customer. Send `full_name`, `phone`, `address` and `city`. |
| `POST /auth/logout` | Revokes the supplied session and returns HTTP 204. |

Example login request for a customer or shopkeeper on Android. Replace the sample values with an account from your test database.

```json
{
  "email": "seller@example.com",
  "password": "REPLACE_WITH_TEST_PASSWORD",
  "channel": "mobile"
}
```

Use `management` for the web console. The login response includes `access_token` and `account`. Pass the opaque token as `Authorization: Bearer <access_token>`. Sessions expire after 12 hours. In Swagger, enter only the token in **Authorize**. Keep separate sessions for customer, seller and administrator tests.

## Platform administration

All routes in this table require a platform administrator. A shopkeeper’s management session still has shop-level access only.

| Route | Purpose |
| --- | --- |
| `GET /platform/overview` | Shop overview and totals. |
| `GET /platform/activity` | Completed sales and active pickups. `days` accepts 7–90 and defaults to 30. |
| `GET /platform/shop-applications` | List pending applications. |
| `POST /platform/shop-applications/{application_id}/approve` | Create the owner, hidden shop and membership. |
| `POST /platform/shops` | Create a shop from `name`, `city` and `is_public`. Returns HTTP 201. |
| `GET /platform/shops/{shop_id}/members` | List assigned shopkeepers. |
| `POST /platform/shops/{shop_id}/members` | Assign by email. Include name as `full_name` and an initial `password` for new accounts. |
| `DELETE /platform/shops/{shop_id}/members/{member_id}` | Revoke one membership. Returns HTTP 204. |
| `PUT /platform/shops/{shop_id}/payment-account` | Link an active Cashfree `vendor_id` to one shop. |

## Staff and inventory

Staff means a platform administrator or a shopkeeper assigned to the target shop. Pass `shop_id` explicitly even when a route has a default. The API checks authorization for that shop.

| Route | Parameters and behavior |
| --- | --- |
| `GET /shops` | Accessible shops, visibility and saved coordinates. Includes hidden shops the caller manages. |
| `PUT /shops/{shop_id}` | Send `name`, `city` and `is_public`. Omitting visibility defaults it to false. |
| `PUT /shops/{shop_id}/pickup-location` | Send `latitude` and `longitude` in decimal degrees. |
| `GET /shops/{shop_id}/payment-account` | Get vendor ID and whether online payments are enabled. |
| `GET /dashboard/summary` | Shop metrics. Query by `shop_id`. |
| `GET /customers` | Customers for `shop_id`. Supports pagination. |
| `GET /transactions` | Sales lines for `shop_id`. Supports pagination. |
| `POST /ai/analyze-product` | Multipart form with `shop_id` and one to three files under the repeated `images` key. Returns a draft and `analysis_id`. |
| `GET /ai/analyses` | Up to 50 recent analyses for `shop_id`. |
| `POST /products/verify` | Create a verified product. Include `analysis_id` to consume a pending draft once. |
| `GET /products` | Shop inventory, queried by `shop_id`. |
| `GET /products/{product_id}` | Product detail, queried by `shop_id`. |
| `PATCH /products/{product_id}` | Send `shop_id` and changed fields. Use `expected_quantity` to detect stock changes since loading. |
| `DELETE /products/{product_id}` | Archive the product in the specified `shop_id`. |

An example `POST /products/verify` body for manual entry follows. Replace `1` with the ID from `GET /shops`.

```json
{
  "shop_id": 1,
  "name": "Bath Soap",
  "category": "Personal care",
  "unit": "1 pack",
  "price": 80,
  "quantity": 10
}
```

Use an ISO date such as `2028-05-31` for `expiry_date`. For an AI draft include the reviewed fields in the verification request. The server stores the submitted product values. [Photo limits and storage](../backend/README.md#product-photos-and-ai-drafts) apply before analysis.

## Assistant and pickup alerts

| Route | Who and what |
| --- | --- |
| `POST /assistant/search` | Mobile customer. Search one item, optionally restricted to a basket’s shop. |
| `POST /assistant/transcribe` | Mobile customer or shopkeeper. Raw mono, 16 kHz signed PCM16 little-endian in `application/octet-stream`. Maximum 20 seconds. Omit `language` on the first request. Subsequent requests can set the query parameter to the detected locale. Returns `text` and `language`. |
| `POST /assistant/speak` | Mobile customer or shopkeeper. Send `text` of 1–1,200 characters and `language`. Returns `audio/mpeg`. |
| `POST /assistant/ready-name` | Mobile shopkeeper. Send `text` to extract a name candidate. The response can contain `name: null`. This call leaves order status unchanged. |
| `GET /pickup/updates` | Mobile sessions. Customers receive their own active orders. Sellers receive placed customer orders for assigned shops. |

Example `POST /assistant/search` request with sample coordinates.

```json
{
  "text": "I need to buy a saop",
  "latitude": 32.7,
  "longitude": 74.85,
  "basket": []
}
```

Use `shop_id` and `basket` entries such as `{"product_id":7,"quantity":1}` when adding to a basket. The response contains `shop_id`, `shop_name`, `distance_km`, `product` and `quantity`. A null distance means no measured distance was available. Display the offer and request confirmation before changing the basket.

Speech accepts `en-IN`, `hi-IN`, `mr-IN`, `bn-IN`, `gu-IN`, `pa-IN`, `ta-IN`, `te-IN`, `kn-IN` and `ml-IN`. Transcription and synthesis share a per-account limit of 40 requests per minute per API process.

## Catalog, checkout and fulfillment

| Route | Access and behavior |
| --- | --- |
| `GET /storefront/shops` | Public. Published shops, optional coordinates and online payment availability. |
| `GET /storefront/shops/{shop_id}/products` | Public. Verified, active, priced and unexpired catalog entries. Check `available` separately. |
| `POST /storefront/shops/{shop_id}/orders` | Mobile customer. Reserve stock in one shop. Returns HTTP 201. |
| `GET /storefront/me/orders` | Mobile customer. Paginated order history. |
| `GET /storefront/me/orders/{order_id}` | Mobile customer. Owner’s receipt. |
| `GET /orders` | Staff. Query by `shop_id` and optional `status`. The `active` filter combines `awaiting_payment`, `placed` and `ready`. Supports pagination. |
| `PATCH /orders/{order_id}/status` | Assigned mobile shopkeeper. Query by `shop_id` and send the next status in JSON. |

Paginated routes accept `limit` from 1 to 100 and a nonnegative `offset`. Defaults are 100 and 0.

Use product IDs returned by the public catalog. Generate a fresh UUID for each new checkout. The following example uses payment on collection.

```json
{
  "request_id": "52827786-9a51-4382-b455-026f7659e843",
  "items": [{"product_id": 7, "quantity": 1}],
  "payment_mode": "pickup",
  "voice_language": "en-IN"
}
```

- Send 1–25 unique product lines. Quantity must be positive, at most 99 and valid for the selling unit. `voice_language` is optional.
- After a timeout, retry the unchanged request with the **same** request ID and customer. Changing the items or payment mode under an existing request ID causes a conflict.
- For `payment_mode: online` include `payment_phone`, a ten-digit number starting with 6–9. The shop must support online payments and the total must be at least ₹1.
- Mark a placed order with `{"status":"ready"}`. At handover, send `{"status":"completed","payment_method":"cash"}`, substituting `upi` or `card` when appropriate. For a paid online pickup, send `{"status":"completed"}`.
- For eligible placed or ready pay-on-collection orders use `{"status":"cancelled"}`. Consult [order states](ARCHITECTURE.md#order-states) for online orders.

## Online payment requests

| Route | Purpose |
| --- | --- |
| `POST /payments/orders/{order_id}/native-session` | Mobile customer. Create or resume a native Cashfree session. Check the returned order if the session is null. |
| `POST /payments/orders/{order_id}/checkout` | Mobile customer. Open or continue the payment-link flow. An existing native session stays on its original path. |
| `POST /payments/orders/{order_id}/{action}` | Mobile customer who owns the order or assigned mobile seller. Replace `{action}` with `refresh` or `cancel`. |
| `POST /payments/cashfree/webhook` | Cashfree callback. The API authenticates the raw body using the provider timestamp and signature. |

See [sandbox setup](../backend/README.md#cashfree-sandbox-and-native-upi) before creating online orders. Use the API’s verified order state after returning from checkout.

## Error responses

Inspect the HTTP status and `detail` field together. Validation errors can contain an array with the field location and message.

| Status | Next step |
| --- | --- |
| 400, 413 or 415 | Check file count, bytes, dimensions and media type. |
| 401 or 403 | Check the session, account role and login channel. For webhooks, check signature verification. |
| 404 | Distinguish a missing route from an inaccessible shop, absent product, ownership mismatch or no matching stock. |
| 409 | Refresh the relevant order, draft or inventory before retrying. |
| 422 | Inspect required fields, quantities, units and the payment phone. |
| 429 | Pause speech requests for a minute. |
| 502 or 503 | Check provider configuration, availability and database health. |

[Project home](../README.md) · [Troubleshooting](TROUBLESHOOTING.md) · [Router source](../backend/app/routers/)
