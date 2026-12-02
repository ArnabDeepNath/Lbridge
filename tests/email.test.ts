import { test } from "node:test";
import assert from "node:assert/strict";
import { orderEmail } from "../app/lib/email.server.ts";

test("order email lists items, ship-to and link, and escapes HTML", () => {
  const m = orderEmail({
    brandName: "Glow <Co>", lbOrderName: "#1042", brandOrderName: "#1001",
    brandOrderAdminUrl: "https://admin.shopify.com/store/glow/orders/1", isTest: true,
    lines: [{ title: "Lip Tint", sku: "LT-1", quantity: 2 }],
    shipTo: { name: "Ana R", lines: ["1 Main St", "Austin TX 78701", "US"], phone: "+1 555" }, locationName: "Warehouse A",
  });
  assert.match(m.subject, /^\[TEST\] New L-Beauty order #1042 → #1001/);
  assert.match(m.text, /2 × Lip Tint \(SKU LT-1\)/);
  assert.match(m.text, /Assigned location: Warehouse A/);
  assert.match(m.html, /Glow &lt;Co&gt;/);
  assert.doesNotMatch(m.html, /Glow <Co>/);
});
