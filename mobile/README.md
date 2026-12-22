# Vyapaar Mobile

Both Android variants use the backend origin configured in [backend.ts](backend.ts).
It currently points to AWS. After deploying the API to Render, set this value
to the Render HTTPS origin and rebuild the APK.

## Live debugging on Windows

Use Node.js 22.11 or newer, JDK 17, and the Android SDK. Start an Android emulator or connect a phone with USB debugging enabled. If Android asks you to authorize the PC for USB debugging, accept the prompt on the phone.

From the repository root, open PowerShell and start Metro.

```powershell
cd mobile
npm.cmd ci
npm.cmd start
```

Keep Metro open. In a second PowerShell window at the repository root, build and launch Vyapaar Debug.

```powershell
cd mobile
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
npm.cmd run android -- --list-devices
```

Choose your phone or emulator from the list. To skip the prompt, run `adb devices` and pass its serial with `npm.cmd run android -- --device <serial>`. The CLI uses ADB reverse over USB to connect the phone to Metro. The debug app installs alongside the standalone app.

Save changes to TypeScript to use Fast Refresh. In the Metro terminal, press `j` to open React Native DevTools, `r` to reload, or `d` to open the device developer menu.

## Standalone APK

### Selling units

For loose products, enter `kg` or `ltr` as the selling unit. Stock and price are per kg or litre, and customers can order in 0.25 increments. Enter `g`, `ml`, or `pieces` for whole units. For prepacked goods use a descriptive unit such as `500 g pack`, with stock and price per pack. Existing package labels continue to use whole units.

Before deploying the backend update to an existing PostgreSQL database, apply [the fractional quantity migration](../backend/migrations/20261221_fractional_order_quantities.sql). Both backend and mobile app must be updated together.

Copy [Vyapaar.apk](artifacts/Vyapaar.apk) to a compatible Android device and open it to install. The APK bundles the configured backend address and connects over the internet. It is signed with the Android debug key for local testing.

To rebuild the download, run `npm.cmd run apk` from `mobile` with the Android SDK configured. It runs Gradle and copies the APK to `mobile/artifacts/Vyapaar.apk`.

## Walk through the app

Open **Log in** to access a customer account or register. You can also browse first. Use **Map** to pick a store and confirm it under the map. The two sample Jammu pins live in [shopLocations.ts](shopLocations.ts). Replace them with verified coordinates and remove the sample flag before using them for directions. Coordinates supplied by the shop API take priority.

Use the heart to save products during this session. Try **List → Try a breakfast list** to match items against available stock. Review quantities and totals in **Basket**. Choose **Pay at pickup** or **Pay online** when the shop supports it. Online checkout opens Cashfree in the phone's browser. Return to the app to see the result or use **Check payment status** under **Orders**. An unpaid online order has no pickup code.

Sign in under **Shopkeeper** using the individual account assigned by a platform admin. You can capture and verify AI drafts, edit or archive inventory, and fulfill pickup orders for assigned shops. For payments collected at pickup, select cash, UPI, or card when completing the order. For a verified online payment, complete the order without collecting money again. Both flows record the sale in the shop's transaction ledger. The **Payments** tab shows the shop's linked vendor account.

In **Stock check**, filter by low stock, expiry or incomplete prices and quantities. Use **Add product with AI** to upload one to three label photos, then check the suggested fields and save the verified product. The backend reports demo mode when its vision provider is unavailable due to missing configuration.

See [backend payment setup](../backend/README.md#online-payments-with-cashfree) for sandbox credentials, webhooks, and shop enablement.
