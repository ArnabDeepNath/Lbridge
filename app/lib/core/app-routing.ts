// Decides which of the two Shopify apps a request belongs to.
// Pure logic so it can be unit tested (see tests/app-routing.test.ts).

export type AppKind = "brand" | "marketplace";

/** Reads (does NOT verify) a session token's claims. The chosen app verifies it. */
export function tokenClaims(request: Request): { aud?: string; dest?: string } | null {
  const url = new URL(request.url);
  const header = request.headers.get("authorization") ?? "";
  const token = url.searchParams.get("id_token") || (/^Bearer\s/i.test(header) ? header.replace(/^Bearer\s+/i, "") : "");
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * 1. No private app configured: everything is the public (brand) app.
 * 2. A session token names its app (aud = client ID): trust that.
 * 3. Otherwise the shop decides: L-Beauty's store = private app.
 */
export function pickAppKind(
  request: Request,
  marketplaceApiKey: string,
  isMarketplaceShop: (shop: string | null) => boolean,
): AppKind {
  if (!marketplaceApiKey) return "brand";
  const claims = tokenClaims(request);
  if (claims?.aud === marketplaceApiKey) return "marketplace";
  if (claims?.aud) return "brand";
  const shop = new URL(request.url).searchParams.get("shop");
  return isMarketplaceShop(shop) ? "marketplace" : "brand";
}
