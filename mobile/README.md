# Vyapaar Mobile (Expo)

## Setup
```bash
npm install
cp .env.example .env
npx expo start
```
Set `EXPO_PUBLIC_API_URL` to the backend address reachable from the phone. `localhost` on a physical phone points to the phone itself. Android emulator commonly uses `10.0.2.2` and the iOS simulator can use `localhost`. For a physical phone on a trusted LAN with Docker Compose, set `BIND_ADDRESS=0.0.0.0` in the root `.env`, recreate the services, and use the computer's LAN IP in the app's API URL. To use the AWS backend from Expo Go, set `EXPO_PUBLIC_API_URL=https://g4evoamal7.execute-api.ap-southeast-2.amazonaws.com` in `mobile/.env` and restart Expo. Release bundles default to that URL.

The **Storefront** lets customers browse published shops, build a basket, sign in or register, and place pickup orders. Choose **Pay at pickup** or **Pay online** when the shop supports it. Online checkout opens Cashfree in the phone's browser. Return to the app to see the result or use **Check payment status** under **My orders**. An unpaid order has no pickup code.

Sign in under **Shopkeeper** using the individual account assigned by a platform admin. You can capture and verify AI drafts, edit or archive inventory, and fulfill pickup orders for assigned shops. For payments collected at pickup, select cash, UPI, or card when completing the order. For a verified online payment, complete the order without collecting money again. Both flows record the sale in the shop's transaction ledger. The **Payments** tab shows the shop's linked vendor account.

See [backend payment setup](../backend/README.md#online-payments-with-cashfree) for sandbox credentials, webhooks, and shop enablement.
