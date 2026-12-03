// One brand: approval, settings, product matching, test order, go-live.

import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { requireMarketplace } from "../lib/guard.server";
import { enqueue } from "../lib/jobs.server";
import { alert } from "../lib/alerts.server";
import { sendTestOrder } from "../lib/handlers/brands.server";
import { StatusBadge, downloadFile, when } from "../lib/ui";
import { config } from "../lib/config.server";
import { emailConfigured } from "../lib/email.server";
import { ensureStockWebhook, inventorySyncMinutes, listLocations, type InventoryReport, type Location } from "../lib/inventory.server";
import { useAppBridge } from "@shopify/app-bridge-react";

interface MatchReport {
  brandVariants: number;
  matched: number;
  conflicts: string[];
  duplicateBrandSkus: string[];
  brandSkusMissing: number;
  unmatchedLbSkus: string[];
  unmatchedLbSkuCount: number;
}

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  await requireMarketplace(request);
  const brand = await db.brand.findUnique({ where: { id: params.id } });
  if (!brand) throw new Response("Not found", { status: 404 });
  const [matching, lastTest, syncing] = await Promise.all([
    db.job.findFirst({ where: { type: "match_variants", status: { in: ["QUEUED", "RUNNING"] }, dedupeKey: `match:${brand.id}` } }),
    db.brandOrder.findFirst({ where: { brandId: brand.id, isTest: true }, orderBy: { createdAt: "desc" } }),
    db.job.findFirst({ where: { type: "sync_inventory", status: { in: ["QUEUED", "RUNNING"] }, dedupeKey: `inv:${brand.id}` } }),
  ]);
  // Locations load best-effort: older installs may not have granted read_locations yet.
  const [brandLocations, lbLocations] = await Promise.all([
    brand.status === "UNINSTALLED" ? Promise.resolve(null) : listLocations(brand.shopDomain).catch(() => null),
    listLocations(config.marketplaceShop).catch(() => null),
  ]);
  return {
    brand,
    matching: !!matching,
    syncing: !!syncing,
    lastTest,
    brandLocations: brandLocations as Location[] | null,
    lbLocations: lbLocations as Location[] | null,
    emailReady: emailConfigured(),
    syncMinutes: inventorySyncMinutes(),
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { admin } = await requireMarketplace(request);
  const form = await request.formData();
  const intent = form.get("intent");
  const id = params.id!;
  const brand = await db.brand.findUniqueOrThrow({ where: { id } });

  switch (intent) {
    case "save": {
      const pct = Number(String(form.get("commission") ?? "10").replace("%", ""));
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { error: "Commission must be between 0 and 100." };
      await db.brand.update({
        where: { id },
        data: {
          name: String(form.get("name") || brand.name),
          vendorName: String(form.get("vendorName") || "").trim() || null,
          commissionBps: Math.round(pct * 100),
          notes: String(form.get("notes") || "") || null,
        },
      });
      return { message: "Saved." };
    }
    case "approve":
      await db.brand.update({ where: { id }, data: { status: "APPROVED", approvedAt: new Date() } });
      await enqueue("match_variants", { brandId: id }, { dedupeKey: `match:${id}` });
      return { message: "Approved. Matching products now." };
    case "match":
      await enqueue("match_variants", { brandId: id }, { dedupeKey: `match:${id}` });
      return { message: "Product matching started." };
    case "test-order": {
      // Ship-to: L-Beauty's own address, so nothing goes to a real customer.
      const res = await admin.graphql(`#graphql
        query LbBridgeOwnAddress { shop { name billingAddress { address1 address2 city provinceCode countryCodeV2 zip phone } } }`);
      const shop = (await res.json()).data?.shop;
      const a = shop?.billingAddress ?? {};
      try {
        await sendTestOrder(id, {
          firstName: "L-Beauty", lastName: "Test order", company: shop?.name ?? null,
          address1: a.address1 ?? null, address2: a.address2 ?? null, city: a.city ?? null,
          provinceCode: a.provinceCode ?? null, countryCode: a.countryCodeV2 ?? null, zip: a.zip ?? null, phone: a.phone ?? null,
        });
      } catch (e) {
        return { error: (e as Error).message };
      }
      return { message: "Test order queued. It will appear in the brand's Orders tagged TEST." };
    }
    case "activate":
      if (brand.mappedVariantCount === 0) return { error: "No products matched yet — run matching first." };
      await db.brand.update({ where: { id }, data: { status: "ACTIVE", activatedAt: brand.activatedAt ?? new Date() } });
      await alert("info", `${brand.name} is live.`);
      return { message: `${brand.name} is live. New paid orders will be sent to their store.` };
    case "save-location": {
      const locationId = String(form.get("locationId") || "");
      const locations = locationId ? await listLocations(brand.shopDomain).catch(() => []) : [];
      const chosen = locations.find((l) => l.id === locationId) ?? null;
      if (locationId && !chosen) return { error: "That location was not found in the brand's store." };
      await db.brand.update({
        where: { id },
        data: { fulfillmentLocationId: chosen?.id ?? null, fulfillmentLocationName: chosen?.name ?? null },
      });
      return { message: chosen ? `New orders will be assigned to ${chosen.name}.` : "Shopify's own routing will choose the location." };
    }
    case "save-inventory": {
      const on = form.get("inventorySync") === "on";
      const lbLocationId = String(form.get("lbLocationId") || "") || null;
      await db.brand.update({ where: { id }, data: { inventorySync: on, lbLocationId } });
      if (on) {
        await ensureStockWebhook(brand.shopDomain, process.env.SHOPIFY_APP_URL || new URL(request.url).origin);
        await enqueue("sync_inventory", { brandId: id, force: true }, { dedupeKey: `inv:${id}` });
        return { message: "Inventory sync is on. The first full sync has started." };
      }
      return { message: "Inventory sync is off. L-Beauty stock for this brand is no longer changed." };
    }
    case "sync-inventory":
      if (!brand.inventorySync) return { error: "Turn inventory sync on first." };
      await enqueue("sync_inventory", { brandId: id, force: true }, { dedupeKey: `inv:${id}` });
      return { message: "Full inventory sync started." };
    case "save-email": {
      const on = form.get("emailOrders") === "on";
      const email = String(form.get("orderEmail") || "").trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
      await db.brand.update({ where: { id }, data: { emailOrders: on, orderEmail: email || null } });
      return { message: on ? `Order emails go to ${email || brand.contactEmail || "the brand's contact email"}.` : "Order emails are off." };
    }
    case "pause":
      await db.brand.update({ where: { id }, data: { status: "PAUSED" } });
      return { message: "Paused. New orders for this brand stay in the L-Beauty portal." };
    default:
      return null;
  }
};

export default function BrandDetail() {
  const { brand, matching, syncing, lastTest, brandLocations, lbLocations, emailReady, syncMinutes } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const report = brand.matchReport as unknown as MatchReport | null;
  const inv = brand.inventorySyncReport as unknown as InventoryReport | null;
  const live = brand.status === "ACTIVE";
  const shopify = useAppBridge();
  const exportOrders = async () => {
    try {
      await downloadFile(`/app/orders-export?brand=${brand.id}`, `l-beauty-orders-${brand.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`);
    } catch (e) {
      shopify.toast.show((e as Error).message, { isError: true });
    }
  };

  return (
    <s-page heading={brand.name}>
      <s-link slot="breadcrumb-actions" href="/app/brands">Brands</s-link>
      {result && "message" in result && result.message && <s-banner tone="success">{result.message}</s-banner>}
      {result && "error" in result && result.error && <s-banner tone="critical">{result.error}</s-banner>}

      <s-section heading="Status">
        <s-paragraph><StatusBadge status={brand.status} /> · {brand.shopDomain} · {brand.contactEmail ?? "no contact email"}</s-paragraph>
        <s-paragraph>Installed {when(brand.installedAt)}{brand.activatedAt ? ` · Live since ${when(brand.activatedAt)}` : ""}</s-paragraph>
        <s-stack direction="inline" gap="base">
          {brand.status === "PENDING_APPROVAL" && (
            <Form method="post">
              <input type="hidden" name="intent" value="approve" />
              <s-button type="submit" variant="primary" disabled={busy}>Approve brand</s-button>
            </Form>
          )}
          {(brand.status === "APPROVED" || brand.status === "PAUSED") && (
            <Form method="post">
              <input type="hidden" name="intent" value="activate" />
              <s-button type="submit" variant="primary" disabled={busy}>Go live</s-button>
            </Form>
          )}
          {live && (
            <Form method="post">
              <input type="hidden" name="intent" value="pause" />
              <s-button type="submit" disabled={busy}>Pause routing</s-button>
            </Form>
          )}
        </s-stack>
      </s-section>

      <s-section heading="Settings">
        <Form method="post">
          <input type="hidden" name="intent" value="save" />
          <s-stack gap="base">
            <s-text-field label="Brand name" name="name" defaultValue={brand.name} />
            <s-text-field
              label="Vendor name in the L-Beauty catalogue"
              name="vendorName"
              defaultValue={brand.vendorName ?? ""}
              details="Only L-Beauty products with this vendor are matched to this brand, so identical SKUs from other brands never mix."
            />
            <s-text-field label="Commission (%)" name="commission" defaultValue={String(brand.commissionBps / 100)} />
            <s-text-area label="Internal notes" name="notes" defaultValue={brand.notes ?? ""} />
            <s-button type="submit" disabled={busy}>Save settings</s-button>
          </s-stack>
        </Form>
      </s-section>

      <s-section heading="Product matching">
        <s-paragraph>
          Matched by SKU between the brand store and L-Beauty. {brand.lastMatchedAt ? `Last run ${when(brand.lastMatchedAt)}.` : "Not run yet."}
        </s-paragraph>
        {matching && <s-banner tone="info">Matching is running — refresh in a minute.</s-banner>}
        {report && (
          <s-stack gap="small-200">
            <s-paragraph>✓ {report.matched} L-Beauty variants matched (brand has {report.brandVariants} variants)</s-paragraph>
            {report.unmatchedLbSkuCount > 0 && (
              <s-paragraph>
                ⚠ {report.unmatchedLbSkuCount} L-Beauty SKU(s) for this vendor not found in the brand store: {report.unmatchedLbSkus.slice(0, 20).join(", ")}
                {report.unmatchedLbSkuCount > 20 ? "…" : ""}
              </s-paragraph>
            )}
            {report.duplicateBrandSkus.length > 0 && (
              <s-paragraph>⚠ SKUs used on more than one brand variant (skipped): {report.duplicateBrandSkus.slice(0, 20).join(", ")}</s-paragraph>
            )}
            {report.conflicts.length > 0 && (
              <s-paragraph>⚠ {report.conflicts.length} variant(s) already mapped to another brand (skipped). Set the vendor name to avoid this.</s-paragraph>
            )}
            {report.brandSkusMissing > 0 && <s-paragraph>⚠ {report.brandSkusMissing} brand variant(s) have no SKU.</s-paragraph>}
          </s-stack>
        )}
        <s-stack direction="inline" gap="base">
          <Form method="post">
            <input type="hidden" name="intent" value="match" />
            <s-button type="submit" disabled={busy || matching || brand.status === "PENDING_APPROVAL"}>
              {report ? "Re-run matching" : "Run matching"}
            </s-button>
          </Form>
          <Form method="post">
            <input type="hidden" name="intent" value="test-order" />
            <s-button type="submit" disabled={busy || brand.mappedVariantCount === 0}>
              Send test order
            </s-button>
          </Form>
        </s-stack>
        {lastTest && (
          <s-paragraph>
            Last test order: <s-link href={`/app/orders/${lastTest.id}`}>{lastTest.brandOrderName ?? lastTest.lbOrderName}</s-link>{" "}
            <StatusBadge status={lastTest.status} />
          </s-paragraph>
        )}
      </s-section>

      <s-section heading="Fulfilment location">
        <s-paragraph>
          Which of the brand’s locations fulfils L-Beauty orders. The brand can also set this in its own LBridge app.
          It is also the stock source for inventory sync.
        </s-paragraph>
        {brandLocations === null ? (
          <s-banner tone="warning">
            Could not load the brand’s locations. The brand needs to open LBridge once to approve the updated permissions.
          </s-banner>
        ) : (
          <Form method="post">
            <input type="hidden" name="intent" value="save-location" />
            <s-stack direction="inline" gap="base" alignItems="end">
              <s-select label="Location" name="locationId" value={brand.fulfillmentLocationId ?? ""}>
                <s-option value="">Let Shopify decide (default)</s-option>
                {brandLocations.map((l) => <s-option key={l.id} value={l.id}>{l.name}</s-option>)}
              </s-select>
              <s-button type="submit" disabled={busy}>Save location</s-button>
            </s-stack>
          </Form>
        )}
      </s-section>

      <s-section heading="Inventory sync">
        <s-paragraph>
          Sets L-Beauty’s stock for this brand’s matched products to the brand’s available stock: within a minute of a
          change, and a full check every {syncMinutes} minutes. Off by default. Leave it off if L-Beauty’s existing product
          sync already updates stock, so two systems don’t overwrite each other.
        </s-paragraph>
        <Form method="post">
          <input type="hidden" name="intent" value="save-inventory" />
          <s-stack gap="base">
            <s-checkbox label="Sync this brand’s stock to L-Beauty" name="inventorySync" value="on" defaultChecked={brand.inventorySync} />
            <s-select label="L-Beauty location to update" name="lbLocationId" value={brand.lbLocationId ?? ""}>
              <s-option value="">L-Beauty’s primary location</s-option>
              {(lbLocations ?? []).map((l) => <s-option key={l.id} value={l.id}>{l.name}</s-option>)}
            </s-select>
            <s-button type="submit" disabled={busy}>Save inventory settings</s-button>
          </s-stack>
        </Form>
        {brand.inventorySync && (
          <s-stack gap="small-200">
            {syncing && <s-banner tone="info">Inventory sync is running. Refresh in a minute.</s-banner>}
            {inv ? (
              <>
                <s-paragraph>
                  Last full sync {when(brand.lastInventorySyncAt)}: {inv.checked} checked, {inv.updated} updated, {inv.unchanged} unchanged.
                  Source: {inv.source}. L-Beauty location: {inv.lbLocation || "primary"}.
                </s-paragraph>
                {inv.untrackedAtLb > 0 && (
                  <s-paragraph>⚠ {inv.untrackedAtLb} L-Beauty variant(s) don’t track inventory, so Shopify won’t stop overselling them. Turn on “Track quantity” for these products in L-Beauty.</s-paragraph>
                )}
                {inv.untrackedAtBrand > 0 && <s-paragraph>⚠ {inv.untrackedAtBrand} variant(s) don’t track inventory in the brand’s store and were skipped.</s-paragraph>}
                {inv.missingBrandVariant > 0 && <s-paragraph>⚠ {inv.missingBrandVariant} matched variant(s) no longer exist in the brand’s store. Re-run matching.</s-paragraph>}
                {inv.errors.length > 0 && <s-banner tone="critical" heading="Some stock could not be updated">{inv.errors.slice(0, 3).join(" · ")}</s-banner>}
              </>
            ) : (
              <s-paragraph>The first sync hasn’t finished yet.</s-paragraph>
            )}
            <Form method="post">
              <input type="hidden" name="intent" value="sync-inventory" />
              <s-button type="submit" disabled={busy || syncing}>Sync now</s-button>
            </Form>
          </s-stack>
        )}
      </s-section>

      <s-section heading="Order emails">
        <s-paragraph>
          Sends the brand an email for every L-Beauty order created in its store: items, SKUs, ship-to address and a link
          to the order. A backup to the order itself.
        </s-paragraph>
        {!emailReady && (
          <s-banner tone="warning">Email isn’t set up on the server yet (RESEND_API_KEY and EMAIL_FROM). Emails will be logged as failed until it is.</s-banner>
        )}
        <Form method="post">
          <input type="hidden" name="intent" value="save-email" />
          <s-stack gap="base">
            <s-checkbox label="Email the brand for each order" name="emailOrders" value="on" defaultChecked={brand.emailOrders} />
            <s-email-field
              label="Send to"
              name="orderEmail"
              defaultValue={brand.orderEmail ?? ""}
              placeholder={brand.contactEmail ?? "orders@brand.com"}
              details="Leave empty to use the store’s contact email."
            />
            <s-button type="submit" disabled={busy}>Save email settings</s-button>
          </s-stack>
        </Form>
      </s-section>

      <s-section slot="aside" heading="Go-live checklist">
        <s-paragraph>{brand.status !== "PENDING_APPROVAL" ? "✓" : "○"} Approve the brand</s-paragraph>
        <s-paragraph>{brand.vendorName ? "✓" : "○"} Confirm the vendor name</s-paragraph>
        <s-paragraph>{brand.mappedVariantCount > 0 ? "✓" : "○"} Review product matching</s-paragraph>
        <s-paragraph>{lastTest?.brandOrderId ? "✓" : "○"} Test order received by the brand</s-paragraph>
        <s-paragraph>{live ? "✓" : "○"} Go live</s-paragraph>
        <s-link href={`/app/orders?brand=${brand.id}`}>{"View this brand's orders"}</s-link>
        <s-button onClick={exportOrders} variant="tertiary">Export this brand’s orders (CSV)</s-button>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
