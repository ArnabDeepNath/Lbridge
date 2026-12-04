// Turns what a merchant types as their store into a myshopify.com domain.

/** Accepts "brand", "brand.myshopify.com", "https://brand.myshopify.com/admin" or "admin.shopify.com/store/brand". */
export function normalizeShopInput(raw: string): string {
  let s = raw.trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/^https?:\/\//, "");
  const adminPath = s.match(/^admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/);
  if (adminPath) return `${adminPath[1]}.myshopify.com`;
  s = s.split(/[/?#]/)[0];
  if (/^[a-z0-9][a-z0-9-]*$/.test(s)) return `${s}.myshopify.com`;
  return s;
}
