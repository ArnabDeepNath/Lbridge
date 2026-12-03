// Inventory sync planning (pure, unit tested in tests/inventory.test.ts).
// Brand stock is the source of truth; L-Beauty's quantity is set to match it.

export interface StockRow {
  mappingId: string;
  lbInventoryItemId: string | null;
  lbTracked: boolean;
  /** Brand "available" quantity, or null when the brand doesn't track this item / has no level at the location. */
  brandQty: number | null;
  lastSyncedQty: number | null;
}

export interface StockUpdate {
  mappingId: string;
  lbInventoryItemId: string;
  quantity: number;
}

export interface StockPlan {
  updates: StockUpdate[];
  unchanged: number;
  untrackedAtBrand: number;
  untrackedAtLb: number;
  missingLbItem: number;
}

/**
 * - Negative brand stock (oversold) becomes 0 on L-Beauty.
 * - Unchanged quantities are skipped unless `force` (first sync after enabling).
 * - Items the brand doesn't track are skipped: their quantity means nothing.
 * - Items L-Beauty doesn't track are still set, but counted, because Shopify
 *   only stops overselling for tracked items.
 */
export function planStockUpdates(rows: StockRow[], force = false): StockPlan {
  const plan: StockPlan = { updates: [], unchanged: 0, untrackedAtBrand: 0, untrackedAtLb: 0, missingLbItem: 0 };
  for (const r of rows) {
    if (!r.lbInventoryItemId) {
      plan.missingLbItem += 1;
      continue;
    }
    if (r.brandQty === null) {
      plan.untrackedAtBrand += 1;
      continue;
    }
    if (!r.lbTracked) plan.untrackedAtLb += 1;
    const quantity = Math.max(0, Math.trunc(r.brandQty));
    if (!force && r.lastSyncedQty === quantity) {
      plan.unchanged += 1;
      continue;
    }
    plan.updates.push({ mappingId: r.mappingId, lbInventoryItemId: r.lbInventoryItemId, quantity });
  }
  return plan;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Indexes of quantities rejected as "not stocked at location" in an inventorySetQuantities error list. */
export function notStockedIndexes(errors: { field?: string[] | null; code?: string | null; message?: string | null }[]): number[] {
  const out = new Set<number>();
  for (const e of errors) {
    const notStocked = e.code === "ITEM_NOT_STOCKED_AT_LOCATION" || /not stocked/i.test(e.message ?? "");
    if (!notStocked) continue;
    const idx = (e.field ?? []).map((f) => Number(f)).find((n) => Number.isInteger(n));
    if (idx !== undefined) out.add(idx);
  }
  return [...out].sort((a, b) => a - b);
}
