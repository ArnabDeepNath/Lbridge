# Two-app setup: LBridge (public) + L-Beauty Order Bridge (private)

## Why two apps

Shopify App Review adds `read_only_own_orders` to every Sales Channel app. After
approval, LBridge can only read orders it created itself. L-Beauty's own
checkout orders, which order routing starts from, would no longer be visible.
Shopify's guidance is a separate, non-sales-channel companion app. Keeping
L-Beauty's brand management, brand orders and reconciliation in that private
app also keeps the "marketplace inside a store" screens out of the App Store
review (requirement 1.1.6).

| | LBridge | L-Beauty Order Bridge |
|---|---|---|
| Installed by | Brands | L-Beauty's store only |
| Config file | `shopify.app.lbridge.toml` | `shopify.app.lbeauty-private.toml` |
| Distribution | Public (unlisted App Store), reviewed | Custom distribution, not reviewed |
| Server env vars | `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` | `MARKETPLACE_API_KEY`, `MARKETPLACE_API_SECRET` |
| Sessions table | `Session` | `MarketplaceSession` |

Both apps use the same server, database, queue and code. Each request is
handled by the app it came from (the session token's client ID, or the shop).
Until `MARKETPLACE_API_KEY` is set, everything keeps running on the public app
as before, so the change is safe to deploy first.

## Steps

1. **Deploy this code** to Vercel. The build runs `prisma migrate deploy`, which
   creates the `MarketplaceSession` table. Nothing changes yet.
2. **Create the private app** in the Partner Dashboard: Apps → Create app →
   create manually. Name it "L-Beauty Order Bridge".
3. **Choose distribution: Custom distribution**, and enter L-Beauty's
   `.myshopify.com` domain. (This cannot be changed later; it is only for this store.)
4. In **API access → Protected customer data**, select name, email, phone and
   address. The app needs them to pass shipping details to brands.
5. Put the new app's **client ID** into `shopify.app.lbeauty-private.toml`, then run:
   ```bash
   shopify app deploy --config lbeauty-private
   ```
   Its `extension_directories` points to an empty folder on purpose, so the
   Sales Channel extension is never deployed to the private app.
6. In Vercel, add `MARKETPLACE_API_KEY` and `MARKETPLACE_API_SECRET` (the
   private app's client ID and secret), plus `DASHBOARD_PASSWORD`. Redeploy.
7. **Install the private app** on L-Beauty's store with the install link from
   the Partner Dashboard (Distribution page). The app opens on the Overview and
   registers L-Beauty's order webhooks.
8. **Check** Brands, Brand orders and Reconciliation show the existing data.
   Place a test order on L-Beauty for a live brand and confirm it reaches the brand.
9. **Uninstall LBridge from L-Beauty's store.** If it is opened there, it now only
   says to use L-Beauty Order Bridge. Brand stores keep LBridge.

## What does not change

Order splitting, sending, tracking, cancellations, refunds, reconciliation,
brand onboarding, the brand install link and test orders all work as before.
Brands see no difference.
