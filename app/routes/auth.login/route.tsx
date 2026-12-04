// Standalone "open LBridge" form (reached from the landing page). Plain HTML so
// it works without Shopify's component script, and shows its errors.

import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from "react-router";
import { Form, useActionData, useLoaderData } from "react-router";

import { login } from "../../shopify.server";
import { loginErrorMessage } from "./error.server";
import { normalizeShopInput } from "../../lib/core/shop-input";

export const meta: MetaFunction = () => [{ title: "Open LBridge" }];

async function loginWithNormalizedShop(request: Request) {
  const form = await request.formData();
  const shop = normalizeShopInput(String(form.get("shop") ?? ""));
  const body = new URLSearchParams({ shop });
  const normalized = new Request(request.url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  return { shop, result: await login(normalized) };
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  if (url.searchParams.get("shop")) {
    // Same normalisation for links like /auth/login?shop=brand
    const shop = normalizeShopInput(url.searchParams.get("shop") ?? "");
    url.searchParams.set("shop", shop);
    const errors = loginErrorMessage(await login(new Request(url.toString(), { headers: request.headers })));
    return { errors, shop };
  }
  return { errors: {}, shop: "" };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, result } = await loginWithNormalizedShop(request);
  return { errors: loginErrorMessage(result), shop };
};

export default function Auth() {
  const loaderData = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const { errors, shop } = actionData || loaderData;
  const error = errors.shop
    ? `${errors.shop}. Use your store's Shopify address, for example your-store.myshopify.com (not your own domain).`
    : "";

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f1f2f4", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", color: "#1a1a1a", padding: "24px 16px" }}>
      <div style={{ width: "100%", maxWidth: 420, background: "#fff", borderRadius: 12, padding: 28, boxShadow: "0 1px 3px rgba(0,0,0,.08)" }}>
        <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>Open LBridge</h1>
        <p style={{ margin: "0 0 20px", color: "#616161", lineHeight: 1.5 }}>
          Enter your Shopify store address. You&apos;ll be taken to Shopify to install or open LBridge.
        </p>
        <Form method="post" style={{ display: "grid", gap: 12 }}>
          <label htmlFor="shop" style={{ fontWeight: 600, fontSize: 14 }}>Store address</label>
          <input
            id="shop"
            name="shop"
            type="text"
            defaultValue={shop}
            placeholder="your-store.myshopify.com"
            autoComplete="on"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "shop-error" : undefined}
            style={{ padding: "10px 12px", fontSize: 15, borderRadius: 8, border: `1px solid ${error ? "#c70a24" : "#8a8a8a"}` }}
          />
          {error && (
            <p id="shop-error" role="alert" style={{ margin: 0, color: "#c70a24", fontSize: 14 }}>{error}</p>
          )}
          <button type="submit" style={{ padding: "11px 16px", fontSize: 15, fontWeight: 600, border: 0, borderRadius: 8, background: "#1a1a1a", color: "#fff", cursor: "pointer" }}>
            Continue to Shopify
          </button>
        </Form>
        <p style={{ margin: "18px 0 0", fontSize: 13, color: "#616161" }}>
          Already installed? Open LBridge from Apps in your Shopify admin.
        </p>
      </div>
    </main>
  );
}
