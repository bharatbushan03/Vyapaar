# Vyapaar management console

Use the Next.js console to publish shops, manage inventory and review sales. Platform administrators work across shops. Shopkeepers see the shops assigned to their account. Customers shop on [Android](../mobile/README.md).

## Start the console

Start the [API](../README.md#1-start-the-api) and [provision the first administrator](../README.md#2-create-the-first-administrator). In a fresh PowerShell terminal at the repository root, run the following commands.

```powershell
Set-Location admin
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd ci
npm.cmd run dev
```

Visit [localhost:3000](http://localhost:3000). The development script binds to `0.0.0.0`, so use a trusted network. For a loopback-only server, run `npx.cmd next dev -H 127.0.0.1` instead and allow the browser origin you use.

| Setting | Where to set it | Local example |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `admin/.env.local` | `http://localhost:8000` |
| `API_CORS_ORIGINS` | Backend environment | `http://localhost:3000` |
| `DASHBOARD_URL` | Backend environment, optional link shown to staff | `http://localhost:3000` |

The browser calls the API directly. Use the origin alone, with no `/api/v1` suffix. Include the port for local origins. Restart the development process after changing settings. A published bundle needs a new export when its API address changes. Keep provider keys and database credentials off the dashboard.

## Bring a shop online

### Approve an application

1. Sign in as a platform administrator. **Platform overview** opens first. Go to **Shops**.
2. Review the pending shop name, address, type, contact details and applicant. Select **Approve application** and confirm.
3. Approval creates a shopkeeper account, a shop and a membership. The owner signs in with the email and password submitted in the application. The shop starts **hidden**.
4. Open the shop and review its catalog before publishing.

### Create a shop directly

In **Shops**, select **+ Add shop**, enter the name and city, choose visibility and select **Create shop**. Open the shop and choose **Shop settings**.

| Task | Action |
| --- | --- |
| Invite an existing shopkeeper | Under **Grant shop access**, enter the shopkeeper’s email and select **Grant access**. |
| Create a shopkeeper | Enter an unused email, full name and initial password of 12–128 characters. Share access details privately. |
| Remove an assignment | Select **Revoke access** beside the member and confirm. Other assignments stay active. |
| Publish or hide | Adjust **Publish to the mobile catalog** and save. An explicit setting takes precedence over the backend’s default shop list. |

Only a platform administrator can change membership. Assigned shopkeepers can edit shop details and visibility. A person with a customer account needs a separate shopkeeper email.

### Check the customer view

Open **Inventory → + Add inventory item**. Enter a name, price, selling unit and available quantity. Select **Save product**. Confirm the shop is **Published** in **Shops**. Compare the shop ID with `GET /api/v1/storefront/shops`. The shopkeeper can then [set a pickup pin on Android](../mobile/README.md#prepare-a-shop). The catalog and pickup pin are separate settings.

## Use a shop workspace

Select a shop in the switcher. A shopkeeper with no assignments should contact the administrator. Check the selected shop before editing a product.

| Section | What to do |
| --- | --- |
| **Overview** | Inspect shop totals, inventory warnings and pending pickups. |
| **Inventory** | Add, edit or archive products. If stock changed during an edit, reload and check the physical count before saving again. |
| **AI drafts** | Review proposed fields and notes. Correct the name, price, quantity, unit and expiry before verifying the draft. |
| **Pickup orders** | Monitor the queue. Use the shopkeeper’s Android session to mark an order ready, complete it or cancel an eligible pickup. |
| **Transactions** | Review completed sale lines, payment method, date and customer. A pickup with three products creates three lines. |
| **Customers** | Inspect customer records for this shop. The same customer can have a separate record at another shop. |
| **Shop settings** | Update the shop profile and catalog visibility. Administrators can also manage assignments. |

**Platform overview** reports completed sales by Indian calendar day and shows the current pickup queue separately. A newly placed order increases the queue. The sale appears after handover. Link a Cashfree vendor through the [payment account API](../backend/README.md#cashfree-sandbox-and-native-upi).

## Check or publish changes

Run `npx.cmd tsc --noEmit --incremental false` in `admin` for a type check. If a fresh checkout lacks the generated route types in `.next/types`, run `npx.cmd next typegen` first.

The default `npm.cmd run build` prepares a Next.js server for `npm.cmd start`. Setting `AMPLIFY_STATIC_EXPORT=1` changes the output to `admin/out/`. See [dashboard delivery](../docs/FRONTEND_CI.md) for the export, repository variables and release checks.

If sign-in fails, compare the browser’s request URL with `NEXT_PUBLIC_API_URL` and check [authentication and CORS](../docs/TROUBLESHOOTING.md#sign-in-and-access). The console requests the `management` channel, which accepts platform admins and shopkeepers.

[Project home](../README.md) · [API reference](../docs/API.md) · [Sign-in artwork](public/market-hero.png)
