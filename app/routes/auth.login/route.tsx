// LBridge uses Shopify managed installation, so merchants never enter a store
// address here (App Store requirement 2.3.1). This page only points them to Shopify.

import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [{ title: "Open LBridge" }];

export const loader = () => null;

export default function Auth() {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f1f2f4", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", color: "#1a1a1a", padding: "24px 16px" }}>
      <div style={{ width: "100%", maxWidth: 440, background: "#fff", borderRadius: 12, padding: 28, boxShadow: "0 1px 3px rgba(0,0,0,.08)", lineHeight: 1.5 }}>
        <h1 style={{ fontSize: 22, margin: "0 0 10px" }}>Open LBridge from Shopify</h1>
        <p style={{ margin: "0 0 10px" }}>
          LBridge runs inside your Shopify admin. Install it from the Shopify App Store, or, if it&apos;s already
          installed, go to <strong>Apps</strong> in your Shopify admin and choose <strong>LBridge</strong>.
        </p>
        <p style={{ margin: 0, color: "#616161", fontSize: 14 }}>You don&apos;t need a separate login or account.</p>
      </div>
    </main>
  );
}
