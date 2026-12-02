// Transactional email through Resend's HTTP API (no extra package needed).
// Set RESEND_API_KEY and EMAIL_FROM (a sender on a domain verified in Resend).

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(msg: { to: string; subject: string; text: string; html: string; replyTo?: string }) {
  if (!emailConfigured()) throw new Error("Email is not set up (RESEND_API_KEY and EMAIL_FROM).");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [msg.to],
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      ...(msg.replyTo || process.env.EMAIL_REPLY_TO ? { reply_to: msg.replyTo || process.env.EMAIL_REPLY_TO } : {}),
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface OrderEmailInput {
  brandName: string;
  lbOrderName: string;
  brandOrderName: string;
  brandOrderAdminUrl: string;
  isTest: boolean;
  lines: { title: string; sku: string; quantity: number }[];
  shipTo: { name: string; lines: string[]; phone: string | null } | null;
  locationName: string | null;
}

/** Plain, scannable order email for the brand's fulfilment team. */
export function orderEmail(o: OrderEmailInput) {
  const subject = `${o.isTest ? "[TEST] " : ""}New L-Beauty order ${o.lbOrderName} → ${o.brandOrderName} in your Shopify store`;
  const items = o.lines.map((l) => `${l.quantity} × ${l.title}${l.sku ? ` (SKU ${l.sku})` : ""}`);
  const ship = o.shipTo ? [o.shipTo.name, ...o.shipTo.lines, ...(o.shipTo.phone ? [`Phone: ${o.shipTo.phone}`] : [])] : ["See the order in Shopify"];
  const text = [
    `${o.isTest ? "TEST ORDER: please cancel it after checking.\n\n" : ""}Hello ${o.brandName},`,
    "",
    `A paid L-Beauty order has been created in your Shopify store as ${o.brandOrderName} (tagged "L-Beauty").`,
    "Fulfil it in Shopify as usual; tracking is sent back to L-Beauty automatically.",
    "",
    "Items:",
    ...items.map((i) => `  - ${i}`),
    "",
    "Ship to:",
    ...ship.map((l) => `  ${l}`),
    ...(o.locationName ? ["", `Assigned location: ${o.locationName}`] : []),
    "",
    `Open in Shopify: ${o.brandOrderAdminUrl}`,
    "",
    "This email is a backup notification from LBridge. The order is already in your Orders list.",
  ].join("\n");
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;line-height:1.5;color:#1a1a1a;max-width:560px">
${o.isTest ? `<p style="background:#fff4e5;padding:8px 12px;border-radius:6px"><strong>TEST ORDER</strong>: please cancel it after checking.</p>` : ""}
<p>Hello ${esc(o.brandName)},</p>
<p>A paid L-Beauty order has been created in your Shopify store as <strong>${esc(o.brandOrderName)}</strong> (tagged “L-Beauty”). Fulfil it in Shopify as usual; tracking is sent back to L-Beauty automatically.</p>
<table style="border-collapse:collapse;width:100%;margin:12px 0">
<tr><th align="left" style="border-bottom:1px solid #ddd;padding:6px 0">Item</th><th align="left" style="border-bottom:1px solid #ddd;padding:6px 0">SKU</th><th align="right" style="border-bottom:1px solid #ddd;padding:6px 0">Qty</th></tr>
${o.lines.map((l) => `<tr><td style="padding:6px 0">${esc(l.title)}</td><td style="padding:6px 0">${esc(l.sku)}</td><td align="right" style="padding:6px 0">${l.quantity}</td></tr>`).join("\n")}
</table>
<p><strong>Ship to</strong><br>${ship.map(esc).join("<br>")}</p>
${o.locationName ? `<p><strong>Assigned location:</strong> ${esc(o.locationName)}</p>` : ""}
<p><a href="${esc(o.brandOrderAdminUrl)}">Open ${esc(o.brandOrderName)} in Shopify</a></p>
<p style="color:#666;font-size:12px">L-Beauty order ${esc(o.lbOrderName)}. This email is a backup notification from LBridge; the order is already in your Orders list.</p>
</div>`;
  return { subject, text, html };
}
