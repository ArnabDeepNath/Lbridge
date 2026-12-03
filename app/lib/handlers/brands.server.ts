// Brand onboarding: install, SKU matching, test orders, uninstall.

import { Prisma } from "@prisma/client";
import db from "../../db.server";
import { alert, logEvent } from "../alerts.server";
import { config, isMarketplace } from "../config.server";
import { enqueue, PermanentError } from "../jobs.server";
import { adminFor, gql } from "../shopify-api.server";
import { matchVariants, skuSearchQuery, normSku, type BrandVariant, type LbVariant } from "../core/sku-match.ts";
import { toMinor } from "../core/money.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */

const REGISTER_WEBHOOK = `#graphql
  mutation LbBridgeWebhookSubscribe($topic: WebhookSubscriptionTopic!, $callbackUrl: String!) {
    webhookSubscriptionCreate(
      topic: $topic
      webhookSubscription: { uri: $callbackUrl, format: JSON }
    ) {
      webhookSubscription { id }
      userErrors { field message }
    }
  }`;

async function ensureEventWebhooks(admin: { graphql: (q: string, opts?: any) => Promise<Response> }, brandStore: boolean) {
  const appUrl = (
    process.env.SHOPIFY_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "https://lbridge-nine.vercel.app")
  ).replace(/\/$/, "");
  const callbackUrl = `${appUrl}/webhooks/events`;
  const topics = [
    "ORDERS_PAID",
    "ORDERS_CANCELLED",
    "REFUNDS_CREATE",
    "FULFILLMENTS_CREATE",
    "FULFILLMENTS_UPDATE",
    // Brand stock changes, for inventory sync (needs read_inventory).
    ...(brandStore ? ["INVENTORY_LEVELS_UPDATE"] : []),
  ];
  for (const topic of topics) {
    try {
      await admin.graphql(REGISTER_WEBHOOK, { variables: { topic, callbackUrl } });
    } catch {
      // Ignore if Protected Customer Data isn't enabled yet in Partner Dashboard.
    }
  }
}

/** Called right after any store installs (or re-installs) the app. */
export async function onInstall(shop: string, admin: { graphql: (q: string, opts?: any) => Promise<Response> }) {
  await ensureEventWebhooks(admin, !isMarketplace(shop));
  if (isMarketplace(shop)) return;
  let info: any = {};
  try {
    const res = await admin.graphql(`#graphql
      query LbBridgeShopInfo { shop { name contactEmail currencyCode plan { partnerDevelopment } } }`);
    info = (await res.json())?.data?.shop ?? {};
  } catch (e) {
    console.error("[install] shop info failed", e);
  }
  // Shopify development stores (used by App Review and for testing) can never
  // take real orders, so they are approved straight away and can test the full
  // flow on their own. They are never set live: only ACTIVE brands receive real
  // L-Beauty orders, and only L-Beauty can make a brand ACTIVE.
  const devStore = info.plan?.partnerDevelopment === true;
  const existing = await db.brand.findUnique({ where: { shopDomain: shop } });
  if (existing && existing.status !== "UNINSTALLED") {
    // A development store left waiting by an earlier install is approved now.
    if (devStore && existing.status === "PENDING_APPROVAL") {
      await db.brand.update({ where: { id: existing.id }, data: { status: "APPROVED", approvedAt: new Date() } });
      await enqueue("match_variants", { brandId: existing.id }, { dedupeKey: `match:${existing.id}` });
    }
    return;
  }
  const status = devStore ? "APPROVED" : "PENDING_APPROVAL";
  const approvedAt = devStore ? new Date() : null;
  const brand = await db.brand.upsert({
    where: { shopDomain: shop },
    create: {
      shopDomain: shop,
      name: info.name ?? shop,
      contactEmail: info.contactEmail ?? null,
      currency: info.currencyCode ?? null,
      vendorName: info.name ?? null,
      status,
      approvedAt,
    },
    update: {
      status,
      approvedAt,
      uninstalledAt: null,
      installedAt: new Date(),
      contactEmail: info.contactEmail ?? existing?.contactEmail,
      currency: info.currencyCode ?? existing?.currency,
    },
  });
  if (devStore) {
    await enqueue("match_variants", { brandId: brand.id }, { dedupeKey: `match:${brand.id}` });
    await alert("info", `Development store connected: ${info.name ?? shop} (${shop}) — approved automatically for testing.`);
  } else {
    await alert("warning", `New brand connected: ${info.name ?? shop} (${shop}) — waiting for approval in the L-Beauty admin.`);
  }
}

export async function onUninstall(shop: string) {
  const brand = await db.brand.findUnique({ where: { shopDomain: shop } });
  if (!brand) return;
  await db.brand.update({
    where: { id: brand.id },
    data: { status: "UNINSTALLED", uninstalledAt: new Date() },
  });
  if (brand.status === "ACTIVE") {
    await alert("error", `${brand.name} uninstalled the app — new orders for this brand will stay in the L-Beauty portal.`);
  }
}

const BRAND_VARIANTS = `#graphql
  query LbBridgeBrandVariants($after: String) {
    productVariants(first: 250, after: $after) {
      nodes { id sku }
      pageInfo { hasNextPage endCursor }
    }
  }`;

const LB_VARIANTS_BY_SKU = `#graphql
  query LbBridgeLbVariants($q: String!, $after: String) {
    productVariants(first: 250, query: $q, after: $after) {
      nodes { id sku product { id vendor } }
      pageInfo { hasNextPage endCursor }
    }
  }`;

/** Job: match a brand's catalogue to L-Beauty variants by SKU (scoped by vendor). */
export async function matchBrandVariants({ brandId }: { brandId: string }) {
  const brand = await db.brand.findUnique({ where: { id: brandId } });
  if (!brand) return;

  // 1. Every variant + SKU in the brand store.
  const brandAdmin = await adminFor(brand.shopDomain);
  const brandVariants: BrandVariant[] = [];
  let after: string | null = null;
  do {
    const data: any = await gql(brandAdmin, BRAND_VARIANTS, { after });
    for (const v of data.productVariants.nodes) brandVariants.push({ id: v.id, sku: v.sku ?? "" });
    after = data.productVariants.pageInfo.hasNextPage ? data.productVariants.pageInfo.endCursor : null;
  } while (after);

  // 2. The matching L-Beauty variants, looked up in SKU batches.
  const lbAdmin = await adminFor(config.marketplaceShop);
  const skus = [...new Set(brandVariants.map((v) => normSku(v.sku)).filter(Boolean))];
  const lbVariants: LbVariant[] = [];
  for (let i = 0; i < skus.length; i += 40) {
    const q = skuSearchQuery(skus.slice(i, i + 40));
    let cursor: string | null = null;
    do {
      const data: any = await gql(lbAdmin, LB_VARIANTS_BY_SKU, { q, after: cursor });
      for (const v of data.productVariants.nodes) {
        lbVariants.push({ id: v.id, sku: v.sku ?? "", productId: v.product.id, vendor: v.product.vendor ?? "" });
      }
      cursor = data.productVariants.pageInfo.hasNextPage ? data.productVariants.pageInfo.endCursor : null;
    } while (cursor);
  }

  const result = matchVariants(brandVariants, lbVariants, brand.vendorName);

  // 3. Save, without stealing variants already mapped to a different brand.
  const taken = await db.variantMapping.findMany({
    where: { lbVariantId: { in: result.matches.map((m) => m.lbVariantId) }, NOT: { brandId } },
    select: { lbVariantId: true },
  });
  const takenSet = new Set(taken.map((t) => t.lbVariantId));
  const toSave = result.matches.filter((m) => !takenSet.has(m.lbVariantId));

  await db.$transaction(async (tx) => {
    await tx.variantMapping.deleteMany({
      where: { brandId, lbVariantId: { notIn: toSave.map((m) => m.lbVariantId) } },
    });
    for (const m of toSave) {
      await tx.variantMapping.upsert({
        where: { lbVariantId: m.lbVariantId },
        create: { ...m, brandId },
        update: { brandVariantId: m.brandVariantId, sku: m.sku, lbProductId: m.lbProductId },
      });
    }
  }, { timeout: 60_000 });

  const report = {
    brandVariants: brandVariants.length,
    matched: toSave.length,
    conflicts: [...takenSet].slice(0, 200),
    duplicateBrandSkus: result.duplicateBrandSkus.slice(0, 200),
    brandSkusMissing: result.brandSkusMissing,
    unmatchedLbSkus: result.unmatchedLbSkus.slice(0, 200),
    unmatchedLbSkuCount: result.unmatchedLbSkus.length,
  };
  await db.brand.update({
    where: { id: brandId },
    data: {
      mappedVariantCount: toSave.length,
      lastMatchedAt: new Date(),
      matchReport: report as unknown as Prisma.InputJsonValue,
    },
  });
}

const LB_VARIANT = `#graphql
  query LbBridgeVariant($id: ID!) { productVariant(id: $id) { id price title product { title } } }`;

/** Creates a TEST order in the brand store using one mapped product. */
export async function sendTestOrder(brandId: string, address: Record<string, string | null>) {
  const brand = await db.brand.findUnique({ where: { id: brandId } });
  if (!brand) throw new PermanentError("Brand not found");
  const mapping = await db.variantMapping.findFirst({ where: { brandId }, orderBy: { updatedAt: "desc" } });
  if (!mapping) throw new PermanentError("Run product matching first — no matched products yet");

  const lbAdmin = await adminFor(config.marketplaceShop);
  const v: any = (await gql(lbAdmin, LB_VARIANT, { id: `gid://shopify/ProductVariant/${mapping.lbVariantId}` }))?.productVariant;
  const price = toMinor(v?.price ?? 0);
  const ref = `TEST-${Date.now()}`;

  await db.lbOrder.create({ data: { lbOrderId: ref, name: ref, currency: brand.currency ?? "INR", routedAt: new Date() } });
  const bo = await db.brandOrder.create({
    data: {
      lbOrderId: ref,
      lbOrderName: ref,
      brandId,
      isTest: true,
      currency: brand.currency ?? "INR",
      subtotalMinor: price,
      transferInput: { email: null, phone: address.phone ?? null, taxesIncluded: true, shippingAddress: address } as Prisma.InputJsonValue,
      lines: {
        create: [{
          lbLineItemId: ref, lbVariantId: mapping.lbVariantId, brandVariantId: mapping.brandVariantId,
          sku: mapping.sku, title: v ? `${v.product.title} — ${v.title}` : mapping.sku,
          quantity: 1, unitPriceMinor: price, lineTotalMinor: price,
        }],
      },
    },
  });
  await logEvent(bo.id, "TEST_CREATED", "Test order requested from the L-Beauty admin");
  await enqueue("transfer_brand_order", { brandOrderId: bo.id }, { dedupeKey: `transfer:${bo.id}` });
  return bo.id;
}
const OWN_TEST_VARIANT = `#graphql
  query LbBridgeOwnTestVariant {
    shop { name currencyCode billingAddress { address1 address2 city provinceCode countryCodeV2 zip phone } }
    productVariants(first: 1, query: "status:active") {
      nodes { id sku price title product { title } }
    }
  }`;

export const SELF_TEST_COOLDOWN_MS = 2 * 60_000;

/**
 * Lets a brand send itself a TEST order with one click, using the first active
 * product in its own store. It never touches L-Beauty's store or customers, so
 * it works before approval and lets anyone (including App Review) check that
 * orders arrive and that fulfilment is picked up.
 */
export async function sendSelfTestOrder(shop: string): Promise<string> {
  const brand = await db.brand.findUnique({ where: { shopDomain: shop } });
  if (!brand || brand.status === "UNINSTALLED") throw new PermanentError("Reload the app and try again.");
  const recent = await db.brandOrder.findFirst({
    where: { brandId: brand.id, isTest: true, createdAt: { gt: new Date(Date.now() - SELF_TEST_COOLDOWN_MS) } },
  });
  if (recent) throw new PermanentError("A test order was sent less than 2 minutes ago. Check your Orders list.");

  const admin = await adminFor(shop);
  const data: any = await gql(admin, OWN_TEST_VARIANT);
  const v = data?.productVariants?.nodes?.[0];
  if (!v) throw new PermanentError("Add at least one active product to your store, then send the test order.");
  const a = data?.shop?.billingAddress ?? {};
  const currency = data?.shop?.currencyCode ?? brand.currency ?? "USD";
  const price = toMinor(v.price ?? 0);
  const ref = `TEST-${Date.now()}`;

  await db.lbOrder.create({ data: { lbOrderId: ref, name: ref, currency, routedAt: new Date() } });
  const bo = await db.brandOrder.create({
    data: {
      lbOrderId: ref,
      lbOrderName: ref,
      brandId: brand.id,
      isTest: true,
      currency,
      subtotalMinor: price,
      transferInput: {
        email: null,
        phone: a.phone ?? null,
        taxesIncluded: true,
        shippingAddress: {
          firstName: "LBridge", lastName: "Test order", company: data?.shop?.name ?? null,
          address1: a.address1 ?? null, address2: a.address2 ?? null, city: a.city ?? null,
          provinceCode: a.provinceCode ?? null, countryCode: a.countryCodeV2 ?? null, zip: a.zip ?? null, phone: a.phone ?? null,
        },
      } as Prisma.InputJsonValue,
      lines: {
        create: [{
          lbLineItemId: ref, lbVariantId: ref, brandVariantId: v.id,
          sku: v.sku || "—", title: `${v.product?.title ?? "Product"} — ${v.title}`,
          quantity: 1, unitPriceMinor: price, lineTotalMinor: price,
        }],
      },
    },
  });
  await logEvent(bo.id, "TEST_CREATED", "Test order requested by the brand");
  // Send it now so the merchant sees it straight away; the queue retries only
  // if this attempt fails.
  try {
    const { transferBrandOrder } = await import("./orders.server");
    await transferBrandOrder({ brandOrderId: bo.id });
  } catch (e) {
    await logEvent(bo.id, "TRANSFER_RETRY", `Sending now failed, queued for retry: ${(e as Error).message}`, "warning");
    await enqueue("transfer_brand_order", { brandOrderId: bo.id }, { dedupeKey: `transfer:${bo.id}` });
  }
  return bo.id;
}

const TEST_ORDER_STATUS = `#graphql
  query LbBridgeTestOrderStatus($ids: [ID!]!) {
    nodes(ids: $ids) { ... on Order { id displayFulfillmentStatus cancelledAt } }
  }`;

/** Reads the brand's recent test orders straight from Shopify, so their status is current without the queue. */
export async function refreshTestOrders(shop: string): Promise<void> {
  const brand = await db.brand.findUnique({ where: { shopDomain: shop }, select: { id: true } });
  if (!brand) return;
  const open = await db.brandOrder.findMany({
    where: { brandId: brand.id, isTest: true, brandOrderId: { not: null }, status: { in: ["TRANSFERRED", "PARTIALLY_FULFILLED"] } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, brandOrderId: true, fulfilledAt: true },
  });
  if (!open.length) return;
  const admin = await adminFor(shop);
  const data: any = await gql(admin, TEST_ORDER_STATUS, { ids: open.map((o) => o.brandOrderId) });
  for (const node of data?.nodes ?? []) {
    const o = open.find((x) => x.brandOrderId === node?.id);
    if (!o) continue;
    if (node.cancelledAt) {
      await db.brandOrder.update({ where: { id: o.id }, data: { status: "BRAND_CANCELLED", cancelledAt: new Date(node.cancelledAt) } });
    } else if (node.displayFulfillmentStatus === "FULFILLED") {
      await db.brandOrder.update({ where: { id: o.id }, data: { status: "FULFILLED", fulfilledAt: o.fulfilledAt ?? new Date() } });
      await logEvent(o.id, "TEST_FULFILLED", "Brand fulfilled the test order");
    } else if (node.displayFulfillmentStatus === "PARTIALLY_FULFILLED") {
      await db.brandOrder.update({ where: { id: o.id }, data: { status: "PARTIALLY_FULFILLED" } });
    }
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
