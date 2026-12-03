// Inventory sync: brand store stock -> L-Beauty's store.
//
// Off by default; switched on per brand on the brand's page in L-Beauty Order
// Bridge. Runs as a full sweep every INVENTORY_SYNC_MINUTES (default 30) and
// immediately for single items when the brand's stock changes
// (inventory_levels/update webhook). The brand's chosen fulfilment location is
// the stock source; without one, the variant's total available stock is used.

import { Prisma } from "@prisma/client";
import db from "../db.server";
import { config } from "./config.server";
import { enqueue, PermanentError } from "./jobs.server";
import { adminFor, gql } from "./shopify-api.server";
import { chunk, notStockedIndexes, planStockUpdates, type StockRow } from "./core/inventory.ts";
import { toGid } from "./core/gid.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */

const BATCH = 100;
const NO_LOCATION = "gid://shopify/Location/0";

export const inventorySyncMinutes = () => Math.max(5, Number(process.env.INVENTORY_SYNC_MINUTES || 30));

const BRAND_STOCK = `#graphql
  query LbBridgeBrandStock($ids: [ID!]!, $locationId: ID!, $byLocation: Boolean!) {
    nodes(ids: $ids) {
      ... on ProductVariant {
        id
        inventoryQuantity
        inventoryItem {
          id
          tracked
          inventoryLevel(locationId: $locationId) @include(if: $byLocation) {
            quantities(names: ["available"]) { name quantity }
          }
        }
      }
    }
  }`;

const LB_ITEMS = `#graphql
  query LbBridgeLbInventoryItems($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on ProductVariant { id inventoryItem { id tracked } }
    }
  }`;

const PRIMARY_LOCATION = `#graphql
  query LbBridgePrimaryLocation { location { id name } }`;

export const LOCATIONS = `#graphql
  query LbBridgeLocations {
    locations(first: 50, includeInactive: false) { nodes { id name isActive fulfillsOnlineOrders } }
  }`;

const SET_STOCK = `#graphql
  mutation LbBridgeSetStock($input: InventorySetQuantitiesInput!, $key: String!) {
    inventorySetQuantities(input: $input) @idempotent(key: $key) {
      userErrors { field message code }
    }
  }`;

const ACTIVATE = `#graphql
  mutation LbBridgeActivateStock($inventoryItemId: ID!, $locationId: ID!, $available: Int, $key: String!) {
    inventoryActivate(inventoryItemId: $inventoryItemId, locationId: $locationId, available: $available) @idempotent(key: $key) {
      userErrors { field message }
    }
  }`;

export interface Location {
  id: string;
  name: string;
}

/** Active locations of a store (for pickers). */
export async function listLocations(shop: string): Promise<Location[]> {
  const data: any = await gql(await adminFor(shop), LOCATIONS);
  return (data?.locations?.nodes ?? [])
    .filter((l: any) => l.isActive !== false)
    .map((l: any) => ({ id: l.id, name: l.name }));
}

export interface InventoryReport {
  checked: number;
  updated: number;
  unchanged: number;
  untrackedAtBrand: number;
  untrackedAtLb: number;
  missingLbItem: number;
  missingBrandVariant: number;
  activated: number;
  errors: string[];
  lbLocation: string;
  source: string;
  finishedAt: string;
}

/** Job: sync one brand's stock to L-Beauty (all matched variants, or just `mappingIds`). */
export async function syncBrandInventory({
  brandId,
  mappingIds,
  force = false,
}: {
  brandId: string;
  mappingIds?: string[];
  force?: boolean;
}): Promise<void> {
  const brand = await db.brand.findUnique({ where: { id: brandId } });
  if (!brand || !brand.inventorySync || brand.status === "UNINSTALLED") return;

  const brandAdmin = await adminFor(brand.shopDomain);
  const lbAdmin = await adminFor(config.marketplaceShop);

  let lbLocationId = brand.lbLocationId;
  let lbLocationName = lbLocationId ?? "";
  if (!lbLocationId) {
    const primary: any = await gql(lbAdmin, PRIMARY_LOCATION);
    lbLocationId = primary?.location?.id ?? null;
    lbLocationName = primary?.location?.name ?? "";
  }
  if (!lbLocationId) throw new PermanentError("L-Beauty has no active location to set stock on.");

  const mappings = await db.variantMapping.findMany({
    where: { brandId, ...(mappingIds?.length ? { id: { in: mappingIds } } : {}) },
    orderBy: { id: "asc" },
  });

  const report: InventoryReport = {
    checked: 0, updated: 0, unchanged: 0, untrackedAtBrand: 0, untrackedAtLb: 0, missingLbItem: 0,
    missingBrandVariant: 0, activated: 0, errors: [], lbLocation: lbLocationName,
    source: brand.fulfillmentLocationName ? `${brand.fulfillmentLocationName} (brand)` : "All brand locations",
    finishedAt: "",
  };

  for (const batch of chunk(mappings, BATCH)) {
    // 1. L-Beauty inventory items (cached on the mapping after the first run).
    const lbById = new Map<string, { id: string; tracked: boolean }>();
    const lbData: any = await gql(lbAdmin, LB_ITEMS, { ids: batch.map((m) => toGid("ProductVariant", m.lbVariantId)) });
    for (const n of lbData?.nodes ?? []) {
      if (n?.id && n.inventoryItem?.id) lbById.set(n.id, { id: n.inventoryItem.id, tracked: n.inventoryItem.tracked !== false });
    }

    // 2. Brand stock at the chosen location (or total available).
    const byLocation = Boolean(brand.fulfillmentLocationId);
    const brandData: any = await gql(brandAdmin, BRAND_STOCK, {
      ids: batch.map((m) => m.brandVariantId),
      locationId: brand.fulfillmentLocationId ?? NO_LOCATION,
      byLocation,
    });
    const brandById = new Map<string, any>();
    for (const n of brandData?.nodes ?? []) if (n?.id) brandById.set(n.id, n);

    const rows: StockRow[] = [];
    const brandItemByMapping = new Map<string, string | null>();
    for (const m of batch) {
      report.checked += 1;
      const lb = lbById.get(toGid("ProductVariant", m.lbVariantId)) ?? null;
      const bv = brandById.get(m.brandVariantId);
      if (!bv) {
        report.missingBrandVariant += 1;
        continue;
      }
      brandItemByMapping.set(m.id, bv.inventoryItem?.id ?? null);
      let brandQty: number | null = null;
      if (bv.inventoryItem?.tracked) {
        if (byLocation) {
          const q = bv.inventoryItem?.inventoryLevel?.quantities?.find((x: any) => x.name === "available");
          brandQty = q ? Number(q.quantity) : 0; // not stocked at that location = none available there
        } else {
          brandQty = Number(bv.inventoryQuantity ?? 0);
        }
      }
      rows.push({ mappingId: m.id, lbInventoryItemId: lb?.id ?? null, lbTracked: lb?.tracked ?? false, brandQty, lastSyncedQty: m.lastSyncedQty });
    }

    const plan = planStockUpdates(rows, force);
    report.unchanged += plan.unchanged;
    report.untrackedAtBrand += plan.untrackedAtBrand;
    report.untrackedAtLb += plan.untrackedAtLb;
    report.missingLbItem += plan.missingLbItem;

    // 3. Set L-Beauty quantities; activate items not yet stocked at the location.
    let pending = plan.updates;
    for (let attempt = 0; attempt < 2 && pending.length; attempt++) {
      const res: any = await gql(lbAdmin, SET_STOCK, {
        key: `inv-${brandId}-${Date.now()}-${attempt}-${pending[0].mappingId}`,
        input: {
          name: "available",
          reason: "correction",
          referenceDocumentUri: `lbridge://inventory-sync/${brandId}`,
          quantities: pending.map((u) => ({
            inventoryItemId: u.lbInventoryItemId,
            locationId: lbLocationId,
            quantity: u.quantity,
            changeFromQuantity: null, // brand stock is the source of truth
          })),
        },
      });
      const errors = res?.inventorySetQuantities?.userErrors ?? [];
      if (!errors.length) {
        report.updated += pending.length;
        await saveSynced(pending, brandItemByMapping, lbById);
        pending = [];
        break;
      }
      const notStocked = notStockedIndexes(errors);
      if (!notStocked.length || attempt > 0) {
        report.errors.push(...errors.slice(0, 5).map((e: any) => e.message));
        break;
      }
      // Stock those items at the L-Beauty location with the right quantity, then retry the rest.
      const toActivate = notStocked.map((i) => pending[i]).filter(Boolean);
      for (const u of toActivate) {
        const act: any = await gql(lbAdmin, ACTIVATE, {
          inventoryItemId: u.lbInventoryItemId, locationId: lbLocationId, available: u.quantity,
          key: `inv-act-${u.mappingId}-${Date.now()}`,
        });
        const actErrors = act?.inventoryActivate?.userErrors ?? [];
        if (actErrors.length) report.errors.push(actErrors[0].message);
        else report.activated += 1;
      }
      await saveSynced(toActivate, brandItemByMapping, lbById);
      report.updated += toActivate.length;
      const activatedIds = new Set(toActivate.map((u) => u.mappingId));
      pending = pending.filter((u) => !activatedIds.has(u.mappingId));
    }

    // Remember inventory item ids even when nothing changed (needed for webhooks).
    const remember = batch.filter((m) => !m.brandInventoryItemId && brandItemByMapping.get(m.id));
    for (const m of remember) {
      await db.variantMapping.update({
        where: { id: m.id },
        data: {
          brandInventoryItemId: brandItemByMapping.get(m.id) ?? null,
          lbInventoryItemId: lbById.get(toGid("ProductVariant", m.lbVariantId))?.id ?? m.lbInventoryItemId,
        },
      });
    }
  }

  report.finishedAt = new Date().toISOString();
  if (!mappingIds?.length) {
    await db.brand.update({
      where: { id: brandId },
      data: { lastInventorySyncAt: new Date(), inventorySyncReport: report as unknown as Prisma.InputJsonValue },
    });
  }
  if (report.errors.length) {
    throw new Error(`Inventory sync finished with errors: ${report.errors.slice(0, 3).join("; ")}`);
  }

  async function saveSynced(
    updates: { mappingId: string; quantity: number; lbInventoryItemId: string }[],
    brandItems: Map<string, string | null>,
    _lb: Map<string, { id: string }>,
  ) {
    for (const u of updates) {
      await db.variantMapping.update({
        where: { id: u.mappingId },
        data: { lastSyncedQty: u.quantity, lbInventoryItemId: u.lbInventoryItemId, brandInventoryItemId: brandItems.get(u.mappingId) ?? undefined },
      });
    }
  }
}

/** Queues a full sync for every brand that has inventory sync on and is due. */
export async function enqueueDueInventorySyncs(): Promise<number> {
  const due = new Date(Date.now() - inventorySyncMinutes() * 60_000);
  const brands = await db.brand.findMany({
    where: {
      inventorySync: true,
      status: { in: ["APPROVED", "ACTIVE"] },
      OR: [{ lastInventorySyncAt: null }, { lastInventorySyncAt: { lt: due } }],
    },
    select: { id: true },
    take: 500,
  });
  for (const b of brands) await enqueue("sync_inventory", { brandId: b.id }, { dedupeKey: `inv:${b.id}` });
  return brands.length;
}

/**
 * Brand stock changed (inventory_levels/update). Queue a sync of just the
 * matched variants that use that inventory item, if the brand has sync on and
 * the change is at the brand's chosen location (or no location is chosen).
 */
export async function onBrandStockChanged(shop: string, inventoryItemId: string | number, locationId: string | number) {
  const brand = await db.brand.findUnique({
    where: { shopDomain: shop },
    select: { id: true, inventorySync: true, fulfillmentLocationId: true },
  });
  if (!brand?.inventorySync) return;
  if (brand.fulfillmentLocationId && brand.fulfillmentLocationId !== toGid("Location", locationId)) return;
  const itemGid = toGid("InventoryItem", inventoryItemId);
  const mappings = await db.variantMapping.findMany({
    where: { brandId: brand.id, brandInventoryItemId: itemGid },
    select: { id: true },
  });
  if (!mappings.length) return;
  await enqueue(
    "sync_inventory",
    { brandId: brand.id, mappingIds: mappings.map((m) => m.id) },
    { dedupeKey: `inv-item:${brand.id}:${itemGid}` },
  );
}

const REGISTER_STOCK_WEBHOOK = `#graphql
  mutation LbBridgeStockWebhook($callbackUrl: String!) {
    webhookSubscriptionCreate(topic: INVENTORY_LEVELS_UPDATE, webhookSubscription: { uri: $callbackUrl, format: JSON }) {
      webhookSubscription { id }
      userErrors { field message }
    }
  }`;

/** Subscribes to the brand's stock changes. Needs read_inventory on the brand store. */
export async function ensureStockWebhook(shop: string, appUrl: string) {
  try {
    await gql(await adminFor(shop), REGISTER_STOCK_WEBHOOK, { callbackUrl: `${appUrl.replace(/\/$/, "")}/webhooks/events` });
  } catch (e) {
    console.warn(`[inventory] could not subscribe to stock changes for ${shop}:`, (e as Error).message);
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
