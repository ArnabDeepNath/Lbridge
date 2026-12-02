import "./env.server";
import "@shopify/shopify-app-react-router/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  DeliveryMethod,
  shopifyApp,
} from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import prisma from "./db.server";
import { isMarketplace } from "./lib/config.server";
import { pickAppKind, type AppKind } from "./lib/core/app-routing.ts";

const DEFAULT_SCOPES = [
  "read_orders",
  "write_orders",
  "read_products",
  "read_inventory", // brand stock for inventory sync
  "read_locations", // brand's fulfilment location
  "read_product_listings",
  "write_resource_feedbacks",
  "read_resource_feedbacks",
  "unauthenticated_read_product_listings",
  "unauthenticated_write_checkouts",
  "unauthenticated_read_checkouts",
  "read_fulfillments",
  "write_fulfillments",
  "read_merchant_managed_fulfillment_orders",
  "write_merchant_managed_fulfillment_orders",
];

const fallbackAppUrl =
  process.env.SHOPIFY_APP_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "https://lbridge-nine.vercel.app");

// Two Shopify apps share this server, database and code:
//
// 1. LBridge (public Sales Channel, App Store): installed by BRANDS. Brand
//    directory listings, receiving L-Beauty orders, test orders.
// 2. L-Beauty Order Bridge (private, custom distribution): installed ONLY on
//    L-Beauty's store. Reads L-Beauty's own checkout orders, which a Sales
//    Channel may not do after App Review applies `read_only_own_orders`, and
//    holds the brand approvals, brand orders and reconciliation screens.
//
// Each request is handled by the app it came from: the session token's
// audience (client ID) when present, otherwise the shop (L-Beauty's store
// = private app, every other store = public app). Without MARKETPLACE_API_KEY
// everything runs on the public app, as before.

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY || "fd77ecddff8c7efa0418e2e93d5c97e5",
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "local-dev-secret",
  apiVersion: ApiVersion.October26,
  scopes: process.env.SCOPES ? process.env.SCOPES.split(",") : DEFAULT_SCOPES,
  appUrl: fallbackAppUrl,
  authPathPrefix: "/auth",
  sessionStorage: new PrismaSessionStorage(prisma),
  // Public app with an unlisted listing: one install link works for every brand.
  distribution: AppDistribution.AppStore,
  webhooks: {
    APP_UNINSTALLED: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/app/uninstalled",
    },
    APP_SCOPES_UPDATE: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/app/scopes_update",
    },
    CUSTOMERS_DATA_REQUEST: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/compliance",
    },
    CUSTOMERS_REDACT: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/compliance",
    },
    SHOP_REDACT: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/compliance",
    },
  },
  hooks: {
    // Runs when L-Beauty or a brand installs (or re-installs) the app.
    afterAuth: async ({ session, admin }) => {
      // Lazy import avoids a module cycle (handlers use this file's exports).
      const { onInstall } = await import("./lib/handlers/brands.server");
      await onInstall(session.shop, admin);
      await shopify.registerWebhooks({ session });
    },
  },
  future: {
    expiringOfflineAccessTokens: true,
  },
  ...(process.env.SHOP_CUSTOM_DOMAIN
    ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] }
    : {}),
});

const MARKETPLACE_SCOPES = [
  "read_orders",
  "write_orders",
  "read_products",
  "read_inventory",
  "write_inventory", // set L-Beauty stock for brands with inventory sync on
  "read_locations",
  "read_fulfillments",
  "write_fulfillments",
  "read_merchant_managed_fulfillment_orders",
  "write_merchant_managed_fulfillment_orders",
];

const marketplaceApiKey = process.env.MARKETPLACE_API_KEY || "";

const marketplaceApp = marketplaceApiKey
  ? shopifyApp({
      apiKey: marketplaceApiKey,
      apiSecretKey: process.env.MARKETPLACE_API_SECRET || "",
      apiVersion: ApiVersion.October26,
      scopes: process.env.MARKETPLACE_SCOPES ? process.env.MARKETPLACE_SCOPES.split(",") : MARKETPLACE_SCOPES,
      appUrl: fallbackAppUrl,
      authPathPrefix: "/auth",
      // Separate table: L-Beauty's store must never mix the two apps' tokens.
      sessionStorage: new PrismaSessionStorage(prisma, { tableName: "marketplaceSession" }),
      // Custom distribution: installed on L-Beauty's store only, no App Store review.
      distribution: AppDistribution.SingleMerchant,
      webhooks: {
        APP_UNINSTALLED: {
          deliveryMethod: DeliveryMethod.Http,
          callbackUrl: "/webhooks/app/uninstalled",
        },
        APP_SCOPES_UPDATE: {
          deliveryMethod: DeliveryMethod.Http,
          callbackUrl: "/webhooks/app/scopes_update",
        },
      },
      hooks: {
        afterAuth: async ({ session, admin }) => {
          // Registers L-Beauty's order webhooks with this app's credentials.
          const { onInstall } = await import("./lib/handlers/brands.server");
          await onInstall(session.shop, admin);
          await marketplaceApp!.registerWebhooks({ session });
        },
      },
      future: {
        expiringOfflineAccessTokens: true,
      },
    })
  : null;

type PublicApp = typeof shopify;
export type { AppKind };

/** Whether the private L-Beauty app is configured on this server. */
export const marketplaceAppEnabled = Boolean(marketplaceApp);

/** The app that owns a shop: L-Beauty's store uses the private app when configured. */
export function appForShop(shop: string | null | undefined): PublicApp {
  return (marketplaceApp && isMarketplace(shop) ? marketplaceApp : shopify) as unknown as PublicApp;
}

export function appKindForShop(shop: string | null | undefined): AppKind {
  return marketplaceApp && isMarketplace(shop) ? "marketplace" : "brand";
}

/** Which app a request belongs to. */
export function appKindForRequest(request: Request): AppKind {
  return pickAppKind(request, marketplaceApp ? marketplaceApiKey : "", (shop) => isMarketplace(shop));
}

export function appForRequest(request: Request): PublicApp {
  return (appKindForRequest(request) === "marketplace" ? marketplaceApp : shopify) as unknown as PublicApp;
}

/** Client ID for App Bridge on the page being served. */
export function apiKeyForKind(kind: AppKind): string {
  return kind === "marketplace" ? marketplaceApiKey : process.env.SHOPIFY_API_KEY || "fd77ecddff8c7efa0418e2e93d5c97e5";
}

/**
 * Webhooks are signed with the secret of the app that registered them. Pick
 * the app by shop, and if the signature does not match, try the other app
 * (for example the public app's uninstall webhook from L-Beauty's store).
 */
async function authenticateWebhook(request: Request) {
  const shop = request.headers.get("x-shopify-shop-domain");
  const first = appForShop(shop);
  const second = (first === (shopify as unknown as PublicApp) ? marketplaceApp : shopify) as unknown as PublicApp | null;
  const copy = second ? request.clone() : null;
  const kindOf = (app: PublicApp): AppKind => (app === (shopify as unknown as PublicApp) ? "brand" : "marketplace");
  try {
    return { ...(await first.authenticate.webhook(request)), appKind: kindOf(first) };
  } catch (error) {
    if (copy && second && error instanceof Response && error.status === 401) {
      return { ...(await second.authenticate.webhook(copy)), appKind: kindOf(second) };
    }
    throw error;
  }
}

export default shopify;
export const apiVersion = ApiVersion.October26;
export const addDocumentResponseHeaders: PublicApp["addDocumentResponseHeaders"] = (request, headers) =>
  appForRequest(request).addDocumentResponseHeaders(request, headers);
export const authenticate = {
  ...shopify.authenticate,
  admin: ((request: Request) => appForRequest(request).authenticate.admin(request)) as PublicApp["authenticate"]["admin"],
  webhook: authenticateWebhook as (
    request: Request,
  ) => Promise<Awaited<ReturnType<PublicApp["authenticate"]["webhook"]>> & { appKind: AppKind }>,
};
export const unauthenticated = {
  ...shopify.unauthenticated,
  admin: ((shop: string) => appForShop(shop).unauthenticated.admin(shop)) as PublicApp["unauthenticated"]["admin"],
};
export const login = shopify.login;
export const registerWebhooks: PublicApp["registerWebhooks"] = (options) =>
  appForShop(options.session.shop).registerWebhooks(options);
export const sessionStorage = shopify.sessionStorage;
