import { timingSafeEqual } from "node:crypto";
import { appKindForRequest, authenticate, marketplaceAppEnabled, registerWebhooks, type AppKind } from "../shopify.server";
import { config, isMarketplace } from "./config.server";
import { adminFor } from "./shopify-api.server";

export function isShopifyEmbeddedRequest(request: Request) {
  const url = new URL(request.url);
  return Boolean(
    url.searchParams.get("shop") ||
      url.searchParams.get("host") ||
      url.searchParams.get("id_token") ||
      url.searchParams.get("embedded") ||
      /^Bearer\s/i.test(request.headers.get("authorization") ?? ""),
  );
}

/**
 * The standalone dashboard (the app opened outside Shopify Admin) shows
 * L-Beauty's orders, brands and payouts, so it needs a password.
 * Set DASHBOARD_PASSWORD on the server; browsers prompt for it once.
 * Without DASHBOARD_PASSWORD the standalone dashboard is switched off.
 */
function requireDashboardPassword(request: Request) {
  const password = process.env.DASHBOARD_PASSWORD || "";
  const challenge = new Response("Sign in to the LBridge dashboard, or open LBridge from your Shopify admin.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="LBridge dashboard", charset="UTF-8"', "Cache-Control": "no-store" },
  });
  if (!password) {
    // No standalone dashboard: show the LBridge landing page (install / open from Shopify).
    throw new Response(null, { status: 302, headers: { Location: "/?login=1", "Cache-Control": "no-store" } });
  }
  const header = request.headers.get("authorization") ?? "";
  if (!/^Basic\s/i.test(header)) throw challenge;
  let given = "";
  try {
    const decoded = Buffer.from(header.replace(/^Basic\s+/i, ""), "base64").toString("utf8");
    given = decoded.slice(decoded.indexOf(":") + 1);
  } catch {
    throw challenge;
  }
  const a = Buffer.from(given);
  const b = Buffer.from(password);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw challenge;
}

/**
 * Authenticates via Shopify Admin when loaded inside Shopify (with shop/host/id_token),
 * or, when opened directly in a browser with the dashboard password, as the L-Beauty marketplace store.
 */
export async function authenticateAdminOrLocal(request: Request) {
  if (isShopifyEmbeddedRequest(request)) {
    const ctx = await authenticate.admin(request);
    await registerMandatoryWebhooks(ctx.session);
    return { ...ctx, embedded: true as const, appKind: appKindForRequest(request) as AppKind };
  }

  requireDashboardPassword(request);
  const shop = config.marketplaceShop || "l-beauty.myshopify.com";
  return {
    session: { shop },
    embedded: false as const,
    appKind: "marketplace" as AppKind,
    admin: {
      graphql: async (query: string, options?: { variables?: Record<string, unknown> }) => {
        const client = await adminFor(shop);
        return client.graphql(query, options);
      },
    },
  };
}

async function registerMandatoryWebhooks(session: Parameters<typeof registerWebhooks>[0]["session"]) {
  try {
    await registerWebhooks({ session });
  } catch {
    // Avoid blocking app loads if webhook registration fails.
  }
}

/**
 * True when this request should see L-Beauty's marketplace screens: L-Beauty's
 * store opening the private L-Beauty Order Bridge app (or the password-protected
 * standalone dashboard). When the private app is not configured yet, L-Beauty's
 * store keeps using the public app as before.
 */
export function isMarketplaceView(ctx: { session: { shop: string }; appKind: AppKind }): boolean {
  if (!isMarketplace(ctx.session.shop)) return false;
  return marketplaceAppEnabled ? ctx.appKind === "marketplace" : true;
}

/** Admin pages that only L-Beauty's own store may open, through the private app. */
export async function requireMarketplace(request: Request) {
  const ctx = await authenticateAdminOrLocal(request);
  if (!isMarketplaceView(ctx)) {
    throw new Response("This page is only available in the L-Beauty Order Bridge app on L-Beauty's store.", { status: 403 });
  }
  return ctx;
}