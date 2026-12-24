# Vyapaar Mobile

Both Android variants use the Render HTTPS origin in [backend.ts](backend.ts).
Keep it in sync with the dashboard's `NEXT_PUBLIC_API_URL`, without `/api/v1`.
After a change, reload the debug app through Metro. Standalone APKs keep
the address they were built with until a new APK is installed.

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

## Voice shopping and pickup alerts

Deploy the [updated API](../backend/README.md#voice-shopping) with `GNANI_API_KEY` at the origin in `backend.ts`. The Gnani integration needs a fresh Android build because it changes the native audio module. The Android app requires location services and foreground location access. It checks again when you return from Settings. You can use approximate location, but nearby results may be less accurate.

1. At the shop, sign in as a shopkeeper and open **Inventory → Set pickup location**. Use the current location or enter coordinates. Preview the pin, then confirm. Only publish the shop entrance. Public shops without a pin still support manual browsing.
2. On the customer device, open **Shop by voice** and sign in. Tap the mic, grant microphone access, and say “I need to buy soap.” The app looks for in-stock items at shops with pins, ordered by straight-line distance. It asks before adding anything. Say “yes” to add the suggestion or “no” to skip. Ask for more items one at a time at the same shop, or say “that’s OK” to open the basket.
3. Review the basket, tap a payment method, and place the order. Allow notifications for pickup updates. For online orders, the seller gets the preparation alert only after the backend verifies payment.
4. The signed-in shopkeeper receives a notification and a spoken announcement. To mute announcements, turn off **Read new pickups aloud** under **Pickup orders**. Choose the right shop, tap the microphone, and say “Priya’s order is ready, notify her.” Confirm the matching order. If names overlap, use the code or tap **Mark ready** on the correct order.
5. The customer receives a ready alert. Open **Orders** to see the pickup code and directions. Show the code at the shop.

Gnani AI detects Bengali, Gujarati, Hindi, Indian English, Kannada, Malayalam, Marathi, Punjabi, Tamil and Telugu. Start with a full sentence such as “मुझे साबुन चाहिए”. Spoken replies and the main payment prompts stay in the first detected language for this basket. Short answers such as “OK” do not change it. Each order retains its own language for pickup notifications. The shopkeeper’s confirmation conversation detects their own language independently. Store, customer and product names retain their original spelling.

Speech requires a network connection. Android records a short clip and plays the generated speech. After a spoken question, the microphone reopens for the reply. It stops after a pause, after 20 seconds, when you leave, or when you tap stop. You can type instead. The server sends clips and spoken text to Gnani, including the pickup name and items for shop announcements. Gemini can interpret product or pickup requests when configured. Never put the provider keys in the app.

During an active pickup or shopkeeper session, a visible Android service checks for updates about every 12 seconds. Keep the app signed in and allow notifications. Tracking stops on sign-out, app termination, or [Android background service timeout](https://developer.android.com/develop/background-work/services/fgs/timeout). Reopen the app and sign in again to retrieve outstanding pickups. With notifications denied, use the in-app status and refresh controls.

The [search backend](../backend/README.md#product-search) supports Elasticsearch. If an older server returns a missing route for assistant search, the signed-in app searches the public catalog locally. Try “I need to buy a saop”. When a shop has no coordinates the app shows that the distance is unknown. The older catalog only reports whether a product is available. Checkout verifies the requested quantity. A stock error, expired session or denied request does not trigger a wider search.

Run `node --experimental-strip-types --test tests/voice.test.mjs tests/productSearch.test.mjs` and `npm.cmd run typecheck` from `mobile` to check commands, catalog matching and types.

## Walk through the app

Open **Log in** to access a customer account or register. You can also browse first. Use **Map** to pick a store and confirm it under the map. Shops with no saved coordinates show **Pin pending**.

Use the heart to save products during this session. Try **List → Try a breakfast list** to match items against available stock. Review quantities and totals in **Basket**. Choose **Pay on collection** or **Pay online with UPI** when the shop supports it. Online checkout uses Cashfree and a compatible UPI app. Return to the app to see the result or use **Check payment status** under **Orders**. An unpaid online order has no pickup code.

Sign in under **Shopkeeper** using the individual account assigned by a platform admin. You can capture and verify AI drafts, edit or archive inventory, and fulfill pickup orders for assigned shops. For payments collected at pickup, select cash, UPI, or card when completing the order. For a verified online payment, complete the order without collecting money again. Both flows record the sale in the shop's transaction ledger. The **Payments** tab shows the shop's linked vendor account.

In **Stock check**, filter by low stock, expiry or incomplete prices and quantities. Use **Add product with AI** to upload one to three label photos, then check the suggested fields and save the verified product. The backend reports demo mode when its vision provider is unavailable due to missing configuration.

See [backend payment setup](../backend/README.md#cashfree-sandbox-and-native-upi) for sandbox credentials, webhooks, and shop enablement.
