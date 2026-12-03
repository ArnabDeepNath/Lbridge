# LBridge: App Store submission pack

Audit date: 3 December 2026. Requirements checked: Shopify App Store requirements
(all 175) and the sales channel section (5.7).

## 1. Listing text (replace what's in the Partner Dashboard)

The app is now a sales channel, so the listing describes the directory as well
as L-Beauty orders, and states the commission (requirement 5.7.6).

**App card subtitle** (56 / 62)
```
Publish to LBridge Directory and receive L-Beauty orders
```

**Introduction** (97 / 100)
```
List products on LBridge Directory and receive L-Beauty marketplace orders in your Shopify store.
```

**App details** (498 / 500)
```
LBridge connects your Shopify store to L-Beauty. Publish products to the LBridge Directory, where buyers check out on your own Shopify checkout. If you sell on the L-Beauty marketplace, paid L-Beauty orders for your products arrive in your store automatically, ready to fulfil as usual or via your 3PL, with tracking sent back to L-Beauty. Choose the location that ships them and download your orders as CSV. The app is free; L-Beauty's commission on L-Beauty sales follows your supplier agreement.
```

**Features** (each under 80)
```
Publish products to LBridge Directory, with checkout on your own store
Receive paid L-Beauty marketplace orders in your Shopify Orders list
Tracking, cancellations and refunds are shared with L-Beauty automatically
Choose which of your locations ships L-Beauty orders
Download your L-Beauty orders as a CSV
```

**Pricing:** Free plan. Plan description:
```
Free. Sales on the L-Beauty marketplace carry L-Beauty's commission as set in your supplier agreement; the app itself charges nothing.
```

**Privacy policy URL:** `https://lbridge-nine.vercel.app/privacy` (public page, added in this round)

**Geographic requirements:** United States and India (the markets in the channel config).

## 2. Media

- **Screenshots:** replace the two that show L-Beauty's admin (Overview, brand approval with "Approve brand" and "Commission %"). Those screens now live in the private L-Beauty app, which is not part of this submission; showing them misrepresents the app and invites a 1.1.6 "marketplace in a store" flag. Use brand-side screens instead:
  1. App home: connected banner + "1. Connect" + "2. Product publishing" with count
  2. "3. L-Beauty orders": approval banner, commission line, test-order button
  3. A product's page on the LBridge Directory with "Buy Now with Shopify"
  4. The test order in the brand's Orders list (tagged L-Beauty, TEST)
  5. Fulfilment location picker + recent orders with the CSV button
- **Screencast (English):** brand view only: install → Connect → publish a product → directory page → Shopify checkout → send test order → it appears in Orders → fulfil → shows Shipped. 3–5 minutes, uploaded to YouTube as Unlisted.
- **Feature image:** the existing one is fine.

## 3. Partner Dashboard settings

- [ ] **Protected customer data**: request name, address and phone (and email only if `SHARE_CUSTOMER_EMAIL` is on), reason "create marketplace orders the merchant fulfils; deleted after the order is created".
- [ ] **Emergency developer contact** (4.5.6).
- [ ] **Navigation icon** 16×16 SVG (5.7.18).
- [ ] **Testing instructions**: paste `docs/reviewer-testing-instructions.md` with `[REVIEW_SUPPORT_EMAIL]` filled in.
- [ ] App name in the dashboard and the listing share "LBridge" (4.1.1).

## 4. Server settings (Vercel)

| Variable | Needed for |
|---|---|
| `LBRIDGE_SUPPORT_EMAIL` | **Required.** Shown in the app and privacy policy. Must be a real inbox |
| `LBRIDGE_TERMS_URL` | Optional. Defaults to the app's own `/terms` page (5.7.7) |
| `DASHBOARD_PASSWORD` | The dashboard outside Shopify (otherwise off) |
| `CRON_SECRET` + a cron calling `/api/jobs/tick` every minute | Queue processing in production |
| `RESEND_API_KEY`, `EMAIL_FROM` | Order emails (only if used) |
| `MARKETPLACE_API_KEY`, `MARKETPLACE_API_SECRET` | The private L-Beauty app (before real orders, not needed for review) |

## 5. Deploy and test before submitting

1. Deploy the code to Vercel (runs the two new migrations).
2. `shopify app deploy --config lbridge` (new scopes `read_inventory`, `read_locations`).
3. On a **new** development store, follow the reviewer instructions word for word, including the optional steps.
4. Open `https://lbridge-nine.vercel.app/privacy` and `/terms` signed out.
   The build now fails if migrations fail (it used to hide this). If the Vercel build fails at `prisma migrate deploy`, check `DATABASE_URL` / `DIRECT_URL` before anything else.
5. Run the compliance check in the Partner Dashboard (automated checks all green).

## 6. Shopify's 10 November 2026 submission rules (check before you click Submit)

- [ ] **Identity verification** completed in the Partner account (now required for new submissions).
- [ ] **Status is not "Submission limited".** After a cooldown, a resubmission counts as a new app. If your organization has any *published* App Store app, each one needs 10+ installs from paid (not development or trial) stores, and only one new app can be in review at a time.
- [ ] **This must be the last rejection.** Each further cooldown is longer than the last, so don't resubmit until every item in this file is done.

## 7. Open risk to settle first

**1.1.2 Use Shopify checkout.** L-Beauty orders are created in brand stores as paid orders, through the API, with an "L-Beauty Marketplace" payment. The customer did pay through Shopify checkout (on L-Beauty's store), so this is defensible, but ask Shopify (the existing support thread) to confirm in writing before resubmitting.

## Audit results

| Area | Status |
|---|---|
| Install, OAuth, session tokens, expiring tokens, GraphQL only (2.3, 1.1.1, 3.1.2, 2.2.4) | Pass |
| Compliance webhooks with HMAC (automated checks) | Pass (route verifies signatures; deploy config includes topics) |
| Test access without credentials or waiting (4.5.4, 4.5.5) | Pass: no login exists; dev stores auto-approved; self-serve test order |
| Billing (1.2.1) | Pass: free, no charges; commission disclosed as L-Beauty's, not the app's |
| Sales channel 5.7.2–5.7.18 | Pass in code: Polaris, ResourceFeedback, count + bulk editor link, marketplace link, commission, approval Banner, disconnect, account section, cart permalinks with attribution, eligibility. Terms always linked: app nav, Connect step, connected state (opens in new window); publishing card in annotated layout; disconnect asks for confirmation |
| 5.7.1 `read_only_own_orders` | Handled by the private L-Beauty app (brand side only reads orders it created) |
| 1.1.6 marketplace in a store | Marketplace screens only in the private app |
| Listing accuracy (4.3, 4.4) | Needs the new text, screenshots and screencast above |
| Privacy policy | Updated for stock, locations, directory, emails; public at /privacy; real contact via `LBRIDGE_SUPPORT_EMAIL` |
| Automated checks here | Type-check clean; 26 tests pass; all 34 Admin GraphQL operations valid on 2026-10. Production build not run here (npm registry unreachable from the build sandbox): Vercel's build is the first real build |
| Legal text | `/terms` is a working draft. L-Beauty should review it |
