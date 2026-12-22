# Vyapaar management console

Platform admins start on the shops directory with totals across all shops. Open a shop to monitor customers, transactions, inventory, AI drafts, and pickups. Create shops and grant or revoke shopkeeper access from the console.

Shopkeepers see their assigned shops. They can manage the shop profile, published catalog, inventory, and AI drafts, and monitor customers, sales, and pickup orders. Customer checkout and seller fulfillment run in the mobile app.

```sh
npm ci
npm run dev
```

Copy `admin/.env.example` to `admin/.env.local` and set `NEXT_PUBLIC_API_URL` before building the web app. This URL is public in the browser bundle. Include the web origin in backend `API_CORS_ORIGINS`. Set `AMPLIFY_STATIC_EXPORT=1` before `npm run build` for an Amplify Hosting static export. The [sign-in image](public/market-hero.png) was generated with the built-in image tool.
