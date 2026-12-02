// Home page. L-Beauty sees the operations overview; a brand sees its
// connection status and the L-Beauty orders it has received.

import type { ReactNode } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, redirect, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { isMarketplace } from "../lib/config.server";
import { authenticateAdminOrLocal } from "../lib/guard.server";
import { queueStats } from "../lib/jobs.server";
import { tick } from "../lib/worker.server";
import { StatusBadge, money, when } from "../lib/ui";
import { connectDirectoryAccount, disconnectDirectoryAccount, type ChannelAdminClient } from "../lib/channel.server";
import { onInstall, refreshTestOrders, sendSelfTestOrder } from "../lib/handlers/brands.server";
import { FooterHelp, SalesChannelSections, type SalesChannelView } from "../lib/sales-channel";

async function salesChannelView(shop: string, request: Request): Promise<SalesChannelView> {
  const [connection, publishedCount, products] = await Promise.all([
    db.channelConnection.findUnique({ where: { shopDomain: shop } }),
    db.directoryProduct.count({ where: { shopDomain: shop, isPublished: true } }),
    db.directoryProduct.findMany({ where: { shopDomain: shop, isPublished: true }, select: { validationMessages: true } }),
  ]);
  return {
    connection: connection ? {
      status: connection.status,
      accountId: connection.accountId,
      accountName: connection.accountName,
      directoryUrl: connection.directoryUrl,
      lastError: connection.lastError,
      connectedAt: connection.connectedAt,
    } : null,
    publishedCount,
    issueCount: products.filter((product) => Array.isArray(product.validationMessages) && product.validationMessages.length > 0).length,
    defaultDirectoryUrl: `${new URL(request.url).origin}/directory/${shop}`,
    supportEmail: process.env.LBRIDGE_SUPPORT_EMAIL || "support@lbridge.app",
    supportUrl: process.env.LBRIDGE_SUPPORT_URL || "",
  };
}

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticateAdminOrLocal(request);
  const form = await request.formData();
  const value = (key: string) => String(form.get(key) ?? "");
  try {
    if (value("intent") === "connect") {
      await connectDirectoryAccount(admin as ChannelAdminClient, session.shop, {
        directoryUrl: `${new URL(request.url).origin}/directory/${session.shop}`,
      });
    } else if (value("intent") === "disconnect") {
      await disconnectDirectoryAccount(session.shop);
    } else if (value("intent") === "test-order" && !isMarketplace(session.shop)) {
      await sendSelfTestOrder(session.shop);
    } else {
      throw new Error("Unknown LBridge account action.");
    }
    const url = new URL(request.url);
    return redirect(`${url.pathname}${url.search}`);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The LBridge account action failed." };
  }
};

/**
 * Moves the background queue forward whenever the app home opens, so newly
 * published products and sent orders show up even if no worker or cron has run
 * yet. Bounded so the page stays fast; a worker or cron still does the rest.
 */
async function processWaitingJobs() {
  const deadline = Date.now() + 5_000;
  try {
    for (let round = 0; round < 3 && Date.now() < deadline; round++) {
      if ((await tick(`home-${process.pid}`, 10)) === 0) break;
    }
  } catch (e) {
    console.error("[home] queue processing failed", e);
  }
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticateAdminOrLocal(request);
  await processWaitingJobs();

  if (!isMarketplace(session.shop)) {
    // Covers stores whose install hook did not run, and development stores
    // left waiting by an earlier install (onInstall approves those).
    const known = await db.brand.findUnique({ where: { shopDomain: session.shop }, select: { status: true } });
    if (!known || known.status === "PENDING_APPROVAL" || known.status === "UNINSTALLED") {
      try {
        await onInstall(session.shop, admin as Parameters<typeof onInstall>[1]);
      } catch (e) {
        console.error("[home] brand setup check failed", e);
      }
    }
    try {
      await refreshTestOrders(session.shop);
    } catch (e) {
      console.error("[home] test order refresh failed", e);
    }
    const [brand, salesChannel] = await Promise.all([
      db.brand.findUnique({ where: { shopDomain: session.shop } }),
      salesChannelView(session.shop, request),
    ]);
    const orders = brand
      ? await db.brandOrder.findMany({
          where: { brandId: brand.id },
          orderBy: { createdAt: "desc" },
          take: 25,
          select: { id: true, lbOrderName: true, brandOrderName: true, status: true, subtotalMinor: true, currency: true, createdAt: true, isTest: true },
        })
      : [];
    return { role: "brand" as const, brand, orders, salesChannel };
  }

  const since = new Date(Date.now() - 7 * 86_400_000);
  const [byStatus, brandsByStatus, attention, queue, salesChannel] = await Promise.all([
    db.brandOrder.groupBy({ by: ["status"], where: { createdAt: { gte: since }, isTest: false }, _count: { _all: true } }),
    db.brand.groupBy({ by: ["status"], _count: { _all: true } }),
    db.brandOrder.findMany({
      where: { OR: [{ status: "FAILED" }, { status: "BRAND_CANCELLED" }, { status: "PENDING", attempts: { gte: 2 } }] },
      orderBy: { updatedAt: "desc" },
      take: 15,
      include: { brand: { select: { name: true } } },
    }),
    queueStats(),
    salesChannelView(session.shop, request),
  ]);
  return {
    role: "marketplace" as const,
    orderCounts: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Record<string, number>,
    brandCounts: Object.fromEntries(brandsByStatus.map((r) => [r.status, r._count._all])) as Record<string, number>,
    attention,
    queue,
    salesChannel,
  };
};

export default function Index() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const channel = <SalesChannelSections data={data.salesChannel} actionError={actionData?.error} />;
  const footer = <FooterHelp supportEmail={data.salesChannel.supportEmail} supportUrl={data.salesChannel.supportUrl} />;
  return data.role === "brand" ? <BrandHome data={data} channel={channel} footer={footer} /> : <MarketplaceHome data={data} channel={channel} footer={footer} />;
}

function MarketplaceHome({ data, channel, footer }: { data: Extract<ReturnType<typeof useLoaderData<typeof loader>>, { role: "marketplace" }>; channel: ReactNode; footer: ReactNode }) {
  const c = data.orderCounts;
  const b = data.brandCounts;
  const total = Object.values(c).reduce((s, n) => s + n, 0);
  return (
    <s-page heading="LBridge Directory & Order Bridge">
      {channel}
      {(b.PENDING_APPROVAL ?? 0) > 0 && (
        <s-banner tone="warning" heading={`${b.PENDING_APPROVAL} brand(s) waiting for approval`}>
          <s-paragraph>
            <s-link href="/app/brands?status=PENDING_APPROVAL">Review new brands</s-link>
          </s-paragraph>
        </s-banner>
      )}

      <s-section heading="Last 7 days">
        <s-stack direction="inline" gap="large">
          <Stat label="Brand orders" value={total} />
          <Stat label="Sent to brands" value={(c.TRANSFERRED ?? 0) + (c.PARTIALLY_FULFILLED ?? 0)} />
          <Stat label="Shipped" value={c.FULFILLED ?? 0} />
          <Stat label="Failed" value={c.FAILED ?? 0} />
          <Stat label="Cancelled by brand" value={c.BRAND_CANCELLED ?? 0} />
        </s-stack>
      </s-section>

      <s-section heading="Needs attention">
        {data.attention.length === 0 ? (
          <s-paragraph>Nothing needs attention. All transfers are running normally.</s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header>L-Beauty order</s-table-header>
              <s-table-header>Brand</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header>Problem</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.attention.map((o) => (
                <s-table-row key={o.id}>
                  <s-table-cell><s-link href={`/app/orders/${o.id}`}>{o.lbOrderName}</s-link></s-table-cell>
                  <s-table-cell>{o.brand.name}</s-table-cell>
                  <s-table-cell><StatusBadge status={o.status} /></s-table-cell>
                  <s-table-cell>{o.lastError ?? "—"}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>

      <s-section heading="Brands">
        <s-stack direction="inline" gap="large">
          <Stat label="Live" value={b.ACTIVE ?? 0} />
          <Stat label="Onboarding" value={b.APPROVED ?? 0} />
          <Stat label="Awaiting approval" value={b.PENDING_APPROVAL ?? 0} />
          <Stat label="Paused" value={b.PAUSED ?? 0} />
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="Background queue">
        <s-paragraph>Queued: {data.queue.QUEUED ?? 0} · Running: {data.queue.RUNNING ?? 0}</s-paragraph>
        <s-paragraph>Gave up: {data.queue.DEAD ?? 0}</s-paragraph>
        {(data.queue.QUEUED ?? 0) > 500 && (
          <s-paragraph>The queue is growing — add another worker process.</s-paragraph>
        )}
      </s-section>
      {footer}
    </s-page>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <s-box padding="base" border="base" borderRadius="base" minInlineSize="140px">
      <s-text color="subdued">{label}</s-text>
      <s-heading>{value.toLocaleString("en-IN")}</s-heading>
    </s-box>
  );
}

function BrandHome({ data, channel, footer }: { data: Extract<ReturnType<typeof useLoaderData<typeof loader>>, { role: "brand" }>; channel: ReactNode; footer: ReactNode }) {
  const { brand, orders } = data;
  const navigation = useNavigation();
  const sending = navigation.state !== "idle" && navigation.formData?.get("intent") === "test-order";
  const live = brand?.status === "ACTIVE";
  const steps = [
    { done: !!brand, label: "App installed" },
    { done: !!brand && brand.status !== "PENDING_APPROVAL", label: "Approved by L-Beauty (development stores are approved automatically)" },
    { done: orders.some((o) => o.isTest && o.brandOrderName), label: "Test order received in your Orders list" },
    { done: live, label: "Live: real L-Beauty orders arrive in your Orders list" },
  ];
  return (
    <s-page heading="LBridge Directory">
      {channel}
      <s-section heading="3. L-Beauty orders">
        {brand ? <StatusBadge status={brand.status} /> : <s-badge tone="warning">Setting up</s-badge>}
        <s-stack gap="small-200">
          {steps.map((s) => (
            <s-paragraph key={s.label}>{s.done ? "✓" : "○"} {s.label}</s-paragraph>
          ))}
        </s-stack>
        <s-paragraph>
          Paid L-Beauty orders for your products are created in your store with the tag “L-Beauty”.
          Fulfil them as usual (or through your 3PL). Tracking is sent back to L-Beauty automatically.
          Please don’t edit the items on these orders; contact L-Beauty if something can’t be shipped.
        </s-paragraph>
        {!live && (
          <s-paragraph>
            Real orders start once L-Beauty sets your store live. You can check the whole flow now with a test order.
          </s-paragraph>
        )}
        <Form method="post">
          <input type="hidden" name="intent" value="test-order" />
          <s-stack gap="small-200">
            <s-button type="submit" variant={live ? "secondary" : "primary"} loading={sending} disabled={!brand}>
              Send a test order to my store
            </s-button>
            <s-text color="subdued">
              Uses the first active product in your store. The order is tagged “TEST”, is marked as paid,
              and sends no email to anyone. Fulfil it to see the status change to Shipped, then cancel or delete it.
            </s-text>
          </s-stack>
        </Form>
      </s-section>

      <s-section heading="Recent L-Beauty orders">
        {orders.length === 0 ? (
          <s-paragraph>No orders yet.</s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header>Your order</s-table-header>
              <s-table-header>L-Beauty order</s-table-header>
              <s-table-header>Value</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header>Received</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {orders.map((o) => (
                <s-table-row key={o.id}>
                  <s-table-cell>{o.brandOrderName ?? "—"}{o.isTest ? " (test)" : ""}</s-table-cell>
                  <s-table-cell>{o.lbOrderName}</s-table-cell>
                  <s-table-cell>{money(o.subtotalMinor, o.currency)}</s-table-cell>
                  <s-table-cell><StatusBadge status={o.status} /></s-table-cell>
                  <s-table-cell>{when(o.createdAt)}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
      {footer}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
