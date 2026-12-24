# Project status and next work

This page describes the features present in the repository. A deployed API or an installed APK may be older. Compare [the running API](API.md) and [the Android build](../mobile/README.md#checks-and-optional-builds) before diagnosing a missing feature.

## Available today

| Area | Implemented | Dependency or limit |
| --- | --- | --- |
| Shop management | Platform reports, applications, approval, membership, publication and pickup pins | Approved shops start hidden. Set visibility and confirm the entrance. |
| Stock | Manual entry, photo drafts, verification, edits, archive and stock flags | Gemini enables live extraction. The shopkeeper verifies physical stock and price. |
| Shopping | Public catalogs, map, saved items, shopping lists, baskets and order history | One shop per basket. Checkout requires a customer session. |
| Assistant | Typed requests, typo correction, ten speech locales and item confirmation | Gnani credentials enable audio. Elasticsearch augments database search. |
| Checkout | Pay on collection, Cashfree native UPI and support for existing payment links | Online payments depend on a configured vendor and verified provider status. |
| Fulfillment | Pickup queue, ready notifications, spoken announcements and sales ledger | Android polls during a signed-in session. Delivery can pause when the app stops. |
| Operations | SQLite trial, PostgreSQL deployment, Docker Compose, Render configuration and an Amplify workflow | The GitHub workflow publishes the dashboard. API and Android releases follow separate paths. |

## Before a public release

These are proposed release checks. Each should have an owner and evidence from the intended deployment.

| Priority | Work | Evidence to collect |
| --- | --- | --- |
| Access | Review account verification, recovery, administrator protection and ingress limits. | Exercise recovery and revoked access. Run [tenant tests](TESTING.md#tenant-isolation) against an isolated stack. |
| Data | Establish backup, restore, migration and rollback procedures. Define retention for photos, drafts and logs. | Restore a copy, verify fractional quantities and check that private data stays out of public objects and logs. |
| Payments | Verify sandbox and live separation, settlement, support for disputes, refunds and failed attempts. | Reconcile provider records with orders, stock and the transaction ledger. |
| Android | Use a release signing key, confirm the API origin and test permissions on supported devices. | Verify upgrade behavior and a complete pickup on physical customer and seller devices. |
| Reliability | Monitor API errors, payment delays, index freshness and service interruptions. | Test a cold start, disconnected phone, stale index, speech outage and provider timeout. |
| User experience | Review consent, translations and accessible alternatives to voice. | Test each supported language through confirmation, payment selection and a pickup alert. |

## Candidate improvements

- Deliver pickup notifications through a server-initiated channel for app-closed cases. Keep the order list as the recovery path.
- Add automated backend, tenant and mobile checks to continuous integration alongside dashboard delivery.
- Introduce versioned database migrations and operational visibility into pending payments and search indexing.
- Evaluate barcode scanning, duplicate product detection, supplier records and purchase orders with shopkeepers.

These suggestions carry no committed dates. Use the [test plan](TESTING.md) to compare behavior before and after a change.

[Project home](../README.md) · [Architecture](ARCHITECTURE.md)
