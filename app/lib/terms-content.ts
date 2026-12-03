// LBridge terms and conditions, shared by the in-app page (/app/terms) and the
// public page (/terms). Sales channel requirement 5.7.7: terms must be
// reachable at any point, and open in a new window.
// L-Beauty's legal team should review this text before launch.

import type { PolicySection } from "./privacy-content";

export const TERMS_UPDATED = "3 December 2026";

export function lbridgeTerms(contactEmail: string): PolicySection[] {
  return [
    {
      paragraphs: [
        "These terms apply when a Shopify merchant (“you”) installs the LBridge app or connects a store to the LBridge Directory, operated by L-Beauty (“we”, “us”). By connecting, you agree to them.",
      ],
    },
    {
      heading: "LBridge Directory",
      bullets: true,
      paragraphs: [
        "Your LBridge Directory account is created from your Shopify store. There is no separate sign-up, password or API key.",
        "Only products you publish to the LBridge Directory sales channel are listed. You can unpublish any product, or disconnect, at any time.",
        "Buyers check out on your own Shopify checkout. LBridge never takes payment for directory sales and charges no commission on them.",
        "Eligibility: stores selling to the United States (USD) or India (INR). Listed products need an image of at least 800 × 800 pixels and a SKU on every variant. We may decline or remove listings that break Shopify’s Acceptable Use Policy or applicable law.",
      ],
    },
    {
      heading: "L-Beauty marketplace orders",
      bullets: true,
      paragraphs: [
        "If you have a supplier agreement with L-Beauty and L-Beauty makes your store live, paid L-Beauty orders for your products are created in your store for you to fulfil.",
        "L-Beauty’s commission on these orders is set in your supplier agreement (10% unless the agreement says otherwise) and is shown in the app. L-Beauty deducts it when paying you; the app does not charge or collect it.",
        "You fulfil these orders as you normally would. Tracking, cancellations and refunds are shared with L-Beauty automatically.",
      ],
    },
    {
      heading: "Fees",
      paragraphs: [
        "The LBridge app is free. There are no plans, subscriptions or usage charges.",
      ],
    },
    {
      heading: "Your data",
      paragraphs: [
        "We handle store, product and order data as described in the LBridge Privacy Policy.",
      ],
    },
    {
      heading: "Disconnecting",
      paragraphs: [
        "Disconnect in the app or uninstall it at any time. Your directory listings are removed when you disconnect or uninstall. L-Beauty orders already in your store stay there.",
      ],
    },
    {
      heading: "Changes and contact",
      paragraphs: [
        `We may update these terms and will post changes here. Last updated ${TERMS_UPDATED}. Questions: contact L-Beauty${
          contactEmail ? ` at ${contactEmail}` : " through the support contact on the app’s listing"
        }.`,
      ],
    },
  ];
}
