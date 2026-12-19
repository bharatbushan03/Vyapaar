# Vyapaar tenant architecture

The web app is a management console. Platform admins can open every shop, view cross-shop totals, create shops, update profiles, and grant or revoke shopkeeper access. Shopkeepers see their assigned shops, inventory, pickup status, AI drafts, customers, and transactions.

The mobile app handles commerce. Customers browse published catalogs, sign in to place pickup orders, and see their own receipts and order statuses. A shopkeeper signs in to the mobile app to prepare a pickup, cancel it, or record the in-person payment. Completing a pickup records its sales lines in the shop's transaction ledger.

## Authorization

- A shop is the tenant. `shop_memberships` links individual shopkeeper accounts to allowed shops. The API checks membership on each shop request and scopes product, customer, draft, order and transaction queries to that shop.
- Platform access requires the `platform_admin` account role. Customer self-registration creates only `customer` accounts.
- Management sessions can read orders. A shopkeeper mobile session is required to change fulfillment status. This session distinction controls the supported workflow. It does not attest the physical device.
- Customer order history is scoped by the authenticated account's per-shop customer record. Requests that reuse an order identifier cannot retrieve a different customer's receipt.
- Supabase row-level security is enabled on the new identity and membership tables. The backend owns those tables and applies application permissions on direct database connections.

Passwords use scrypt and per-account salts. Sessions use random opaque tokens, with only token digests stored in PostgreSQL. They expire after 12 hours, and sign-out revokes the token. For a public release, configure HTTPS, ingress rate limits, account recovery, email verification and operational access controls. [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

## Existing data

The new authorization tables are additive. Existing shops, customers, products, transactions, and AI drafts retain their shop IDs. Existing orders remain visible to their shop's management team. Customer history contains orders placed by that account under the new login system. Existing mock data remains in **Vyapaar Demo Market**.

## Checkout and fulfillment

The API takes prices from the shop's catalog and reserves stock in a single transaction. It rejects items from another shop. Repeated checkout requests from the same customer return the same order. Cancelling a pickup releases stock. Completing it records a transaction for each line once, using the payment method selected by the shopkeeper. Payment happens at the store.
