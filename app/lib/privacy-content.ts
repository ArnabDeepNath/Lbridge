// Privacy policy text, shared by the in-app page (/app/privacy-policy) and the
// public page for the App Store listing (/privacy).

export interface PolicySection {
  heading?: string;
  paragraphs: string[];
  bullets?: boolean;
}

export const POLICY_UPDATED = "3 December 2026";

export function privacyPolicy(contactEmail: string): PolicySection[] {
  return [
    {
      paragraphs: [
        "This Privacy Policy explains how L-Beauty (“we”, “us”, or “our”) collects, uses, stores, and shares information when you use the LBridge app, which brands install, and the L-Beauty Order Bridge app that L-Beauty uses on its own store (together, the “App”). By installing or using the App, you agree to the terms described below.",
      ],
    },
    {
      heading: "Information We Collect",
      bullets: true,
      paragraphs: [
        "Store information, including shop domain and account details required to authenticate the App.",
        "Order data, including line items, pricing, and fulfillment information needed to route orders.",
        "Customer data required for fulfillment, such as names, shipping addresses, and phone numbers.",
        "Product and inventory details needed for catalog matching and order splitting.",
        "Stock levels and the names of your locations, used only if L-Beauty turns on inventory sync for your store or you choose a location for L-Beauty orders.",
        "Products you publish to LBridge Directory (title, description, first image, variants, SKUs, prices and availability), to show them on your directory page.",
        "The email address for order notifications, if L-Beauty turns them on for your store.",
      ],
    },
    {
      heading: "How We Use Information",
      bullets: true,
      paragraphs: [
        "Split L-Beauty orders by brand and create them in the correct brand Shopify stores.",
        "Sync fulfillment status, tracking, cancellations, and refunds back to L-Beauty.",
        "Show your published products on your LBridge Directory page and send buyers to your own Shopify checkout.",
        "Keep L-Beauty’s stock in line with yours and send L-Beauty orders to the location you choose, when those options are turned on.",
        "Email you a copy of each L-Beauty order sent to your store, when order emails are turned on.",
        "Calculate reconciliation reports for L-Beauty, such as gross sales and the amounts L-Beauty owes each brand under its supplier agreement. The App itself charges no fees.",
        "Provide support and troubleshoot issues with order routing or fulfillment.",
      ],
    },
    {
      heading: "Data Retention",
      paragraphs: [
        "Customer names, addresses and phone numbers are kept only until the order has been created in the brand’s store, then deleted. Order records (items, quantities, amounts, status and tracking) are kept for L-Beauty’s reconciliation and accounting. When you uninstall the App, your directory listings are removed, and Shopify’s data-deletion requests are honoured automatically.",
      ],
    },
    {
      heading: "Sharing of Information",
      paragraphs: [
        "We share information only as needed to operate the App: order details with the brand that fulfils the order, and with service providers that host the App or send its emails. We do not sell merchant or customer data.",
      ],
    },
    {
      heading: "Security",
      paragraphs: [
        "We use reasonable administrative, technical, and physical safeguards, including encrypted connections and restricted access to the App’s data. No method of transmission or storage is completely secure, and we cannot guarantee absolute security.",
      ],
    },
    {
      heading: "Contact Us",
      paragraphs: [
        `If you have questions about this Privacy Policy or want to request data deletion, contact L-Beauty${
          contactEmail ? ` at ${contactEmail}` : " through the support contact on the App’s listing"
        }.`,
      ],
    },
    {
      heading: "Updates",
      paragraphs: [`We may update this Privacy Policy from time to time and will post changes here. Last updated ${POLICY_UPDATED}.`],
    },
  ];
}

export const privacyContactEmail = () => process.env.LBRIDGE_PRIVACY_EMAIL || process.env.LBRIDGE_SUPPORT_EMAIL || "";
