# How Vyapaar works

The shop is the unit of access, stock and fulfillment. A customer can shop at many stores over time. Each basket, pickup order and sale belongs to one shop.

```mermaid
flowchart LR
    Customers["Customers and shopkeepers"] --> Phone["Android app"]
    Staff["Administrators and shopkeepers"] --> Web["Next.js console"]
    Phone -->|HTTPS| API["FastAPI"]
    Web -->|HTTPS| API
    API --> DB[("PostgreSQL or local SQLite")]
    API --> Photos["Local uploads or Cloudflare R2"]
    API --> Search["Elasticsearch"]
    API --> Gemini["Gemini"]
    API --> Gnani["Gnani speech"]
    Phone -->|UPI checkout| CF["Cashfree"]
    API -->|Create and verify payments| CF
    CF -->|Signed webhook| API
```

The database is authoritative for shop visibility, membership, product details, inventory, order ownership and payment records. External search, speech, vision, R2 storage and online payments are independently configurable. [Backend configuration](../backend/README.md) describes each fallback.

## Where to change a feature

| Feature | Client | Server |
| --- | --- | --- |
| Account access and shop assignments | [Android login](../mobile/auth.tsx), [console](../admin/app/tenants.tsx) | [Identity checks](../backend/app/access.py), [accounts](../backend/app/routers/auth.py), [shops](../backend/app/routers/tenants.py) |
| Inventory and photo review | [Shopkeeper workspace](../mobile/workspace.tsx), [web workspace](../admin/app/workspace.tsx) | [Products](../backend/app/routers/core.py), [vision](../backend/app/services/vision.py), [storage](../backend/app/services/object_storage.py) |
| Shopping and order history | [Market](../mobile/market.tsx), [map](../mobile/ShopMap.tsx) | [Storefront and fulfillment](../backend/app/routers/storefront.py) |
| Voice and text search | [Voice shopping](../mobile/VoiceShop.tsx), [local matcher](../mobile/productSearch.ts) | [Assistant](../backend/app/routers/assistant.py), [index](../backend/app/services/catalog_search.py), [speech](../backend/app/routers/speech.py) |
| Readiness and alerts | [Seller commands](../mobile/ShopAssistant.tsx), [Android monitor](../mobile/android/app/src/main/java/com/vyapaar/app/PickupMonitor.kt) | [Pickup feed](../backend/app/routers/assistant.py), [messages](../backend/app/services/pickup_messages.py) |
| Online checkout | [Basket and UPI callbacks](../mobile/market.tsx) | [Payment routes](../backend/app/routers/payments.py), [reconciliation](../backend/app/services/pickup_payments.py) |
| Platform reporting | [Platform overview](../admin/app/platform.tsx) | [Activity](../backend/app/routers/activity.py) |

## Who can act

The API issues a random bearer token at login. The [identity layer](../backend/app/access.py) stores its digest, checks expiry and account status, and verifies the role, session channel and shop membership where required. Passwords use scrypt with a per-account salt. Sessions last 12 hours. Logout revokes the supplied session.

| Caller | Scope |
| --- | --- |
| Visitor | Published shops and public catalog fields. The Android app also enforces its device location gate. |
| Customer, mobile | Own profile, search, checkout, payments, pickups and receipts. |
| Shopkeeper, management | Assigned shops, profiles, visibility, inventory, drafts and reports. Can monitor orders. |
| Shopkeeper, mobile | Assigned shops, stock operations, pickup alerts, payment checks and fulfillment transitions. |
| Platform administrator, management | All shops, platform reports, applications, shop creation, membership and vendor assignment. |

The client specifies the channel at login. It describes the intended workflow and provides no device attestation. Shopkeeper requests check membership on every protected shop action. Missing access can appear as HTTP 404.

### Data relationships

- [Identity models](../backend/app/models/identity.py) connect accounts to sessions, memberships and customer profiles. Approval creates a hidden shop and an owner membership. Saved settings control publication. Pickup locations are optional.
- [Commerce models](../backend/app/models/entities.py) keep shop products, analyses, photo references, pickup orders, line items, language and transactions. An approved draft creates a verified product. Archiving removes a product from the active catalog.
- The first checkout in a shop links the account to a shop-specific customer record. Order history joins through that relationship. Two accounts with the same display name still have separate receipts.
- [Payment models](../backend/app/models/payments.py) associate a shop with a vendor and an online order with its payment and any native provider session. Payment and pickup statuses have separate meanings.

## From a request to an offer

1. Android checks location access. A spoken request goes through transcription. A typed request can proceed without the speech provider.
2. The assistant interprets one item. Optional Gemini output is validated as a product, quantity and unit. A local parser handles common requests when needed.
3. Elasticsearch can narrow the candidate set. The API checks public shops, verified products, valid prices, expiry, unit increments and remaining stock. An existing basket restricts the shop.
4. Exact terms rank ahead of corrections. Among comparable matches the API uses straight-line distance to the shop pin. If no public shop has a pin, the response can have a null distance. A distance estimate is independent of road travel time.
5. The customer confirms the offer. Only then does the app change the basket. A separate checkout action reserves stock.

An older server can lack the search route. [Android compatibility behavior](../mobile/README.md#what-works-on-older-servers) covers this case. A successful storefront request does not prove the speech and assistant routes are deployed.

## Order states

```mermaid
stateDiagram-v2
    [*] --> placed: Pay on collection
    [*] --> awaiting_payment: Online checkout
    awaiting_payment --> placed: Payment verified
    awaiting_payment --> cancelled: Confirmed unpaid closure
    placed --> ready: Shopkeeper confirms
    placed --> cancelled: Eligible unpaid pickup
    ready --> cancelled: Eligible unpaid pickup
    ready --> completed: Handover
    completed --> [*]
    cancelled --> [*]
```

**Checkout** uses current catalog prices and conditionally decrements available stock in a database transaction. Invalid quantities, unavailable stock or a mismatched shop abort the operation. A request UUID identifies one checkout in a shop. Repeating the same customer’s request with the same product quantities and payment mode returns the existing order.

**Online payment** starts with payment status `pending`. An app callback or signed webhook triggers verification. The API checks provider order details, amount, currency and payment attempts before confirming payment. A customer leaving the UPI app does not establish success or failure. The backend also reconciles pending payments while running.

**Cancellation** restores stock for eligible pay-on-collection orders. For an online reservation, the payment workflow resolves cancellation or expiry before release. The application blocks normal cancellation of paid orders. A refund requires separate handling.

**Completion** records one transaction per pickup line. A seller selects cash, UPI or card for money collected at the counter. An online payment records `cashfree`. The dashboard aggregates completed sale lines by Indian calendar day.

## What leaves the device

| Data | Destination and handling |
| --- | --- |
| Customer location | The Android app supplies coordinates to search. The endpoint uses them for ranking and does not save them as a pickup location. |
| Shop entrance | A staff member explicitly saves the coordinates. Published storefront responses can expose them. The map loads [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles. |
| Audio and spoken prompts | The backend handles audio in memory and sends speech requests to Gnani. Spoken order announcements can include customer names and products. The order keeps its selected language. |
| Product photos and requests | With Gemini configured, images or request text can go to Gemini. The API stores the draft and photo references. Public R2 objects can be retrieved by URL. |
| Search index | Product and shop IDs plus normalized product and brand terms. Stock and price are read from SQL. |
| Online payment | Cashfree receives the payment details needed for checkout. The app uses the provider session to initiate payment and asks the API for the result. |

## Runtime limits

- The API process owns the optional payment reconciliation and catalog indexing loops. Suspending the process pauses both. Multiple API processes start separate loops and hold separate speech rate counters.
- The Android monitor polls the feed for the signed-in account. It alerts sellers about newly placed customer orders and customers about ready orders. Seller speech is optional. This depends on a running session and Android service availability.
- The browser dashboard and Android package carry their own API origins. Deployment can update one without the other. Check [the running schema](API.md) and [connection diagnostics](TROUBLESHOOTING.md) during a cutover.

[Project home](../README.md) · [Release readiness](ROADMAP.md#before-a-public-release)
