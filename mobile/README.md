# Vyapaar Mobile (Expo)

## Setup
```bash
npm install
cp .env.example .env
npx expo start
```
Set `EXPO_PUBLIC_API_URL` to the backend address reachable from the phone. `localhost` on a physical phone points to the phone itself. Android emulator commonly uses `10.0.2.2`; iOS simulator can use `localhost`. For a physical phone on a trusted LAN with Docker Compose, set `BIND_ADDRESS=0.0.0.0` in the root `.env` and recreate the services. Use the computer's LAN IP in the mobile app's API URL. For the AWS pilot, set the HTTPS API URL before building the app and connect the device to the private network.

The **Storefront** lets customers browse published shops, build a basket, sign in or register, and place pickup orders. Open **My orders** to see pickup codes and status. Customers pay at the shop.

Sign in under **Shopkeeper** using the individual account assigned by a platform admin. You can manage inventory, capture and verify AI drafts, and fulfill pickup orders in assigned shops. To complete a pickup, select the payment method used at the shop. This records the sale in that shop’s transaction ledger.
