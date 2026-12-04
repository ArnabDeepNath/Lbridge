# LBridge local App Store review — 4 December 2026

This is a local pre-submission check, not Shopify's official review. The canonical locally checkable requirements were fetched with Shopify CLI on 4 December 2026.

## Verification performed

- `npm test`: **26/26 passed**.
- `npm run typecheck`: **passed**.
- `npm run lint`: **passed** (the installed TypeScript ESLint parser reports its pre-existing TypeScript 5.9 support-range warning).
- `DATABASE_URL=postgresql://bridge:bridge@localhost:5432/lbeauty_bridge npm run build`: **passed**; all four Prisma migrations applied to a disposable local database and the production client/server builds completed.
- Production-server smoke tests: `/terms`, `/privacy`, `/directory`, and a populated brand directory returned **200** signed out. Support footers, product content, product counts (including a zero-product connected brand), and the brand-to-directory back-link were verified. Signed-out `/app` returned **302** to `/?login=1`, which returned **200** with the LBridge landing page.
- Live URL checks: `https://lbridge-blond.vercel.app/terms`, `/privacy`, and `/directory` returned **200**, and `/app` reached `/?login=1`. The same three public routes on `https://lbridge-nine.vercel.app` returned **404**.
- `npm ci` reported **34 dependency audit findings (6 moderate, 28 high)**. No automatic audit fix was applied because it could introduce breaking changes.

## Summary

✅ **Likely passing:** 46

❌ **Likely failing:** 1

⚠️ **Needs review:** 1

⏭️ **Groups skipped:** 9 _(see below)_

**Note:** This reviews the subset of requirements selected by Shopify as locally checkable. These and additional requirements will still be reviewed by Shopify upon submission.

## ⚠️ Requirements that need review

⚠️ **1.1.2 Use Shopify checkout**

**Why this needs attention:** Directory buyers use the merchant's Shopify Checkout, but L-Beauty marketplace orders are subsequently created in brand stores through `orderCreate` with `financialStatus: "PAID"`. The source explains that the customer first pays on L-Beauty's Shopify Checkout, but Shopify/Aaron's written confirmation is still required for this marketplace order pattern.

**What was detected:** `app/lib/checkout.server.ts` and `app/lib/core/checkout.ts` use Shopify carts/attributed cart permalinks. `app/lib/handlers/orders.server.ts` creates the matching paid brand order through the Admin API. `docs/reviewer-testing-instructions.md` accurately describes the sequence; `docs/app-store-submission.md` also keeps this as an open risk.

## ❌ Requirements that are likely failing

❌ **2.3.1 Initiate installation from a Shopify-owned surface**

**Why this matters:** The current requirement says not to request manual entry of a `myshopify.com` URL during installation or configuration.

**What was found:** `app/routes/_index/route.tsx` renders a **Shop domain** text input and **Connect store** button. This resolves the bare-401 UX issue from checklist item 12, but conflicts with the current 2.3.1 verification guidance. Replace the form with installation/open-from-Shopify guidance before submission unless Shopify confirms this flow is acceptable.

## Requested 27-item checklist

| # | Local result | Evidence / remaining action |
|---|---|---|
| 1 | ✅ Verified | Public `/terms`; persistent app-menu link; Connect and connected-state links use `target="_blank"`. |
| 2 | ✅ Verified | `ProductPublishingSummary` uses the annotated two-column composition with heading/description left and bordered publishing card right. |
| 3 | ✅ Verified | Public `/directory` lists every connected brand, including zero-product brands, with counts and available images; brand pages link back. The zero-product filter found during review was removed. |
| 4 | ✅ Verified | Disconnect opens a confirmation modal explaining product removal and retained Shopify/L-Beauty orders. |
| 5 | ✅ Verified | In-app Terms/Privacy have `FooterHelp`; public Terms, Privacy, directory home, and brand pages now share `PublicHelpFooter`. |
| 6 | ✅ Verified in code | Public landing and brand views use LBridge and brand-focused copy. Private L-Beauty operations retain the private-app name. |
| 7 | ✅ Verified in code/docs | Connect, app home, Terms, Privacy/listing copy, and reviewer notes distinguish no-commission directory sales from supplier-agreement L-Beauty commissions. Partner Dashboard listing text still needs manual replacement. |
| 8 | ✅ Verified | Reviewer notes state that payment occurs on L-Beauty's Shopify Checkout before the paid brand order is created, with no off-Shopify payment. Written Shopify confirmation remains item 22. |
| 9 | ✅ Verified | Reviewer notes explain each fulfilment permission and limit `write_fulfillments` usage to L-Beauty's own store. |
| 10 | ✅ Verified | App home processes one batch of at most three jobs (`tick(..., 3)`); cron/worker handles the remainder. |
| 11 | ✅ Verified | Build uses `prisma generate && prisma migrate deploy && react-router build` with no ignored migration failure; local production build passed. |
| 12 | ✅ UX verified / ❌ rule conflict | Signed-out `/app` redirects to the LBridge landing page with a shop-domain form. See likely-failing 2.3.1 above. |
| 13 | ✅ Verified | `docs/app-store-submission.md` includes the 10 November 2026 identity/submission-limit rules. |
| 14 | ❌ Still failing live | `lbridge-nine` public routes return 404; `lbridge-blond` returns 200. Redeploy `lbridge-nine` from this `main`, or change Shopify, Vercel, and listing URLs together. |
| 15 | ⚠️ Not verifiable locally | Set/confirm all Vercel environment variables and the every-minute `/api/jobs/tick` cron. |
| 16 | ⚠️ Partner action | Complete identity verification and confirm the Partner account is not Submission limited. |
| 17 | ⚠️ Not released locally | Run `shopify app deploy --config lbridge` with the correct Partner account after the code/URL review. No Shopify release was created during this local test. |
| 18 | ⚠️ Manual media task | Replace screenshots with brand-side-only captures without browser/desktop chrome. |
| 19 | ⚠️ Manual media task | Record the complete brand-only screencast, including directory home, checkout, test order, fulfilment, and Shipped. |
| 20 | ⚠️ Partner action | Complete customer-data access, emergency contact, 16px icon, listing text, and reviewer support details in Partner Dashboard. |
| 21 | ⚠️ Partially verified | Local production public-route flow passed. A new development-store install and the full embedded live flow still need testing. |
| 22 | ⚠️ External confirmation | Obtain Aaron/Shopify's written approval of the paid marketplace-order API pattern. |
| 23 | ⚠️ Needs decision | `write_fulfillments` remains declared because the public app can still serve L-Beauty's store when the private app is not configured. Remove it from LBridge only after the private companion app is confirmed operational and the code path no longer needs it. |
| 24 | ⚠️ Legal review | L-Beauty must approve the draft Terms text. |
| 25 | ❌ Partial | `ArnabDeepNath/Lbridge` default branch is `main`, but the repository was **PUBLIC** when checked. Make it private if required. |
| 26 | ✅ Code structure / ⚠️ operational | Separate private companion config exists. Keep the old app custom-only and do not submit/publish it as a duplicate. |
| 27 | ⚠️ Blocked by missing input | Rejection-email links were not supplied, so they could not be checked. |

## Skipped groups

- **5.1 Online store** — no theme extension detected.
- **5.2 Payment** — no payment extension and payment-gateway scope combination detected.
- **5.3 Payment facilitator** — opt-in only; not requested.
- **5.4 Purchase option** — no subscription/deferred-payment scope combination detected.
- **5.5 Product sourcing** — opt-in only; not requested.
- **5.6 Checkout customization** — no checkout UI extension detected.
- **5.8 Post purchase** — no post-purchase extension detected.
- **5.9 Mobile app builders** — opt-in only; not requested.
- **5.10 Donation** — opt-in only; not requested.

## Resources

- [App Store requirements documentation](https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements)
- [Best practices for apps](https://shopify.dev/docs/apps/launch/shopify-app-store/best-practices)
- [About billing for your app](https://shopify.dev/docs/apps/launch/billing)
- [Submitting your app for review](https://shopify.dev/docs/apps/launch/app-store-review/submit-app-for-review)
