# Vyapaar for Android

Customers and shopkeepers use the same React Native app. Start on the shopping screen or select **Shopkeeper** to manage a shop. Platform administrators use the [web console](../admin/README.md).

[Customer shopping](#shop-as-a-customer) · [Voice shopping](#voice-shopping-and-pickup-alerts) · [Shop setup](#prepare-a-shop) · [Fulfillment](#prepare-and-hand-over-an-order) · [Developer setup](#develop-on-windows)

## Before you start

| Permission or service | When you need it |
| --- | --- |
| Internet | The catalog, login, stock checks, orders and speech all contact the backend. |
| Location | Turn on device location and allow foreground access to enter the app. Approximate access works. Near a shop, a more accurate fix improves distance estimates. |
| Microphone | Grant access when you choose to speak. You can type requests and use the buttons instead. |
| Notifications | Allow pickup alerts. If alerts are disabled, check **Orders** or **Pickup orders** in the app. |
| Camera or photo library | Use these for shopkeeper product photos. Manual product entry is also available. |

Returning from Android Settings rechecks location. If a fix is unavailable, move where the phone can get a signal and try again. The pickup pin identifies the storefront entrance. Customer coordinates used in a search do not become a shop pin.

## Shop as a customer

1. **Choose a shop.** Browse first or select **Sign in** from the profile menu to create a customer account. In **Map**, see shops around your location, choose one and confirm **Shop at …**. A shop marked **Pin pending** can still have a catalog. Switching shops asks before clearing an existing basket.
2. **Find products.** Search by name, brand or category. The heart saves a product for this session. Use **List** to enter several items separated by commas or new lines. Review the matches, skipped items and quantities before adding them.
3. **Review the basket.** Each order belongs to one shop. A listing can sell out before checkout. Check the selling units, quantity and total. Sign in to place an order.
4. **Choose payment yourself.** Select payment on collection or online UPI when the shop supports it. For UPI, supply the requested phone number and use a compatible UPI app. Return to Vyapaar to check the result.
5. **Manage your account and orders.** Open **Account** for orders, saved items at the current shop, your basket and shopping list. Tap the pencil or **Address & contact** to edit your profile. **Save profile** applies changes and **Cancel** discards them. Guests can browse these shortcuts and sign in to see their order history.
6. **Collect the order.** Watch **History** for the ready status. Check the pickup location and show the pickup code at the shop. An online order awaiting verification is still pending. Use **Check payment status** on that order after an interrupted payment.

The app keeps customer and shopkeeper sign-ins encrypted on the device and checks them with the server when reopened. Server sessions expire after 12 hours, so an expired session requires signing in again.

The bell opens pickup notifications. The profile button opens sign-in, account and shopkeeper options. Tap outside a popup, choose another tab or press Android Back to close it. Signing out clears your basket and saved items on this device.

Scroll down a long page to hide the bottom tabs and basket shortcut. Scroll up to bring them back. The map and account keep the tabs visible. Android’s reduced motion setting keeps the tabs in place and turns off the pulse on loading placeholders. When refreshing, the app keeps existing products and orders visible.

A basket can contain up to 25 distinct items, with at most 99 units per item. Loose `kg` and litre units support quarter-unit steps. Pieces, grams, millilitres and packaged units use whole steps.

## Voice shopping and pickup alerts

Tap **Speak** in the shopping header and sign in as a customer. On narrow screens look for the microphone icon. The call starts listening when it opens. Name several items in one request and the assistant searches them together, then displays and reads all matches at once. Nothing is added automatically. Tap **Add** or **Remove**, say “yes” to add all, or name the items you want to add or skip. All selected items must be from the same shop. The assistant speaks its reply and listens again. Use **Mute** to stop microphone capture, **Speaker** to silence or restore AI replies, and **End** when finished. **Switch to text** opens a text field. Switch back to voice to resume listening.

| You say or type | What happens |
| --- | --- |
| “I need to buy a soap.” | The assistant checks for an available product and offers a shop, item and price. |
| “Rice, potatoes and milk.” | All matching items appear together, with each shop, unit and price. |
| “Potatoes” or “aloo” | The assistant looks for potatoes, including baby potatoes. Ask for “aloo bhujia” to find the snack. |
| “Yes.” | The app adds all found items to the basket. |
| “Leave rice and add potatoes.” | The app skips rice and adds potatoes. Say “remove rice” to remove it from the basket. |
| “Two packs of rice.” | The app checks the basket’s shop and shows the matching offer. |
| “That’s all.” after adding an item | The basket opens so you can choose payment and place the order. |

A spelling such as “saop” can match Bath Soap. Common product names spoken in Indian languages can match their catalog spelling, such as “आलू” for Potatoes. Check the product, unit and shop before answering yes. Exact matches take priority over spelling corrections. Distance is calculated from pickup pins. **Distance unknown** means the shop has no usable coordinates. Confirm the pickup address before ordering.

### Language and privacy

The first spoken request selects the transaction language. Try “मुझे साबुन चाहिए” or “எனக்கு சோப்பு வேண்டும்”. The assistant keeps the detected language for follow-up prompts and the main checkout choices, including after a brief “OK”. Product and shop names keep their catalog spelling.

Gnani handles Bengali, Gujarati, Hindi, Indian English, Kannada, Malayalam, Marathi, Punjabi, Tamil and Telugu. Typed requests can work without speech credentials. Typing alone does not run speech-language detection.

Recording stops after a pause, when you mute or leave the screen, or after 20 seconds. The server sends clips and spoken text to Gnani. Shop announcements can include a pickup name and items. Gemini can process the request text when configured. See [provider and data flow](../docs/ARCHITECTURE.md#what-leaves-the-device).

### What works on older servers

If an older API returns a generic `404 Not Found` for assistant search, the app checks the customer session and searches public listings locally. It can also use that path when a server reports missing pickup pins. The public catalog reports availability, so the server verifies the final quantity at checkout. A genuine out-of-stock response keeps the search within the requested shop.

Speech and pickup monitoring require the corresponding server routes. See [the route checks](../docs/TROUBLESHOOTING.md#assistant-search-and-speech) if typing works but audio or alerts fail.

## WhatsApp ordering

Under **Shop → WhatsApp ordering**, use the registered international number, save and copy or share the published store link. Under **Orders → WhatsApp requests**, review the stock and current total, accept the original basket or lower quantities and share a confirmation link. Enter zero to leave out a product. Use **Share status via WhatsApp** on confirmed pickups to prepare a status message.

Customers can select **Order via WhatsApp** from an enabled shop’s basket and choose a pickup interval. Press **Send** manually in WhatsApp. Use **History → WhatsApp requests** or the shop’s review link to check the final quantities and confirm. Online orders still require payment. The regular checkout remains available.

See the [setup and demonstration guide](../docs/WHATSAPP.md).

## Prepare a shop

1. Open **Shopkeeper**. Sign in with an assigned account or use **Apply for a shop**. Choose the shop entrance on the map; Vyapaar fills the city and address from the pin. An administrator reviews the application and publishes the shop with its saved location.
2. Open **Shop** and select the correct shop. Under **Set pickup location**, tap **Use current location** at the shop entrance or enter the coordinates. Preview the pin and tap **Confirm shop pin**. Use **Review pickup pin** to change it later. A published shop’s coordinates are public.
3. Use **Add** for manual entry or **Scan label** to start a photo draft. Capture one to three clear photos showing the product name, label, barcode, batch and expiry where applicable. Use **Analyze photos** to upload them. Review recent unfinished scans under **Shop → Label drafts**.
4. Check the physical stock, selling unit, price, label and expiry. Correct uncertain fields, then choose **Save verified product**. A draft is a suggestion. Missing Gemini configuration produces a labeled demo draft.
5. Check **Home → Needs attention** for pickup orders, stock, expiry and missing fields. Tap a product in **Stock** to edit or archive it. Open **Shop → Payments & payouts** for the linked vendor details.

### Shop assistant

Tap **Shop assistant** on Home. Enter up to ten changes on separate lines. Use the full product name, adding the brand if there are several matches. English and Hindi dictation use the phone’s on-device speech recognizer on Android 12+ with a compatible offline language pack. Typing also works. Local stock commands and category suggestions stay on the phone. Only confirmed product fields go to the shop API.

| Request | Result |
| --- | --- |
| Add 10 kg rice and 5 kg potatoes | Increases both counts |
| Set milk stock to 4.5 ltr | Replaces the count |
| दूध का दाम 55 करो | Sets the milk price to ₹55 |
| New 12 pieces bread at 40 | Opens a product draft for review |

Check the original and new values before pressing **Save changes**. The updated server validates the entire batch together. A server without the batch route processes one product at a time. If interrupted, check the latest stock before repeating a delivery.

The sales chart uses seven Indian calendar days including today. **Restock list** subtracts remaining stock from completed sales over that period, rounded up to a selling increment. It excludes expired listings. Without sales history or on an older server, low stock still appears for manual review. Select rows to share a list through Android. Sharing does not place an order.

For loose rice at ₹80 per kilogram, enter `kg` with a price of `80`. A 0.5 kg order then costs ₹40. For a sealed half-kilogram pack, use `500 g pack` and enter the price and stock in packs.

## Prepare and hand over an order

Open **Pickup orders** on the assigned shopkeeper account. A placed customer order can trigger a notification and a spoken summary. Customers see ready-for-pickup updates in the bell menu and hear the announcement while the app is open. Use **Read new pickups aloud** to control shopkeeper announcements. Online orders enter preparation after payment verification.

1. Prepare the listed products. Say “Priya’s order is ready, notify her” or select **Mark ready**. If two names match, identify the correct order by its code. Confirm the choice.
2. The customer’s app detects the ready status and can show a pickup notification. At handover, match the customer’s code to the order.
3. For payment on collection, record cash, UPI or card. For a verified online payment, avoid a second charge. Complete the pickup to record the sale.

Pickup alerts rely on an active signed-in session. Android checks for updates about every 12 seconds while active and backs off to about 45 seconds after errors or while inactive. Signing out, closing the task or Android stopping the service can interrupt alerts. Reopen the app and refresh the order list to recover. These checks do not wake a terminated app.

## Develop on Windows

The repository contains an Android project. Use Node.js 22.11 or newer, npm, JDK 17, Android SDK Platform 37, Build Tools 37.0.0 and NDK 27.1.12297006. [Gradle settings](android/build.gradle) specify minimum API 24 and target API 36. Use the checked-in Gradle wrapper.

From the repository root, prepare Metro in PowerShell.

```powershell
Set-Location mobile
npm.cmd ci
npm.cmd start
```

Metro listens on `127.0.0.1:8081`. Keep it running. In another terminal in `mobile`, prepare USB debugging.

```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
adb devices
adb reverse tcp:8081 tcp:8081
```

Authorize the computer on the phone. With several devices, specify the target with `adb -s SERIAL`. If **Vyapaar** is already installed, open it and use Fast Refresh for TypeScript changes. Press `r` in Metro to reload.

## Connect a phone to the API

[backend.ts](backend.ts) sets `BACKEND_URL` for the catalog, authentication, voice and pickup monitor. The committed origin is `https://vyapaar-api-8b98.onrender.com`. Use an origin without `/api/v1`. Changing a dashboard environment variable does not change the phone.

For a local API on the development computer, keep the server bound to loopback and run this additional command for a USB-connected debug device.

```powershell
adb reverse tcp:8000 tcp:8000
```

Temporarily use `http://127.0.0.1:8000` for the debug origin in `backend.ts`. An Android emulator can use `http://10.0.2.2:8000`. The [debug networking policy](android/app/src/debug/res/xml/debug_network_security.xml) permits these local addresses. Restore the HTTPS origin before sharing changes or preparing a standalone APK. A standalone release blocks cleartext traffic.

Verify the chosen origin with `/health` and `/api/v1/storefront/shops`. Check that the shop ID and catalog match your dashboard. Metro on port 8081 and the API on port 8000 serve different purposes.

## Checks and optional builds

Run these checks from `mobile`. They leave installed apps and APKs untouched.

```powershell
npm.cmd run typecheck
node --experimental-strip-types --test tests/*.test.mjs
python ../backend/tests/seller_smoke.py
```

Build only when you need an install or a native change. Changes to Kotlin, the Android manifest, native dependencies or Gradle require a new native package.

| Command in `mobile` | Effect |
| --- | --- |
| `npm.cmd run android -- --list-devices` | Choose a device, build and launch `com.vyapaar.app.debug` with Metro already running. |
| `npm.cmd run android -- --device SERIAL` | Target one authorized device directly. |
| `npm.cmd run apk` | Assemble a standalone test APK and copy it to `mobile/artifacts/Vyapaar.apk` through `postapk`. |
| `npm.cmd run apk:copy` | Copy an existing release output without compiling it again. |

The standalone package `com.vyapaar.app` embeds its API address and JavaScript. It uses the Android debug key for testing. A previously installed standalone APK keeps its original code until replaced.

[Project home](../README.md) · [Troubleshooting](../docs/TROUBLESHOOTING.md) · [Cashfree setup](../backend/README.md#cashfree-sandbox-and-native-upi)
