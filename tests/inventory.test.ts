import { test } from "node:test";
import assert from "node:assert/strict";
import { chunk, notStockedIndexes, planStockUpdates, type StockRow } from "../app/lib/core/inventory.ts";

const row = (over: Partial<StockRow>): StockRow => ({
  mappingId: "m", lbInventoryItemId: "gid://shopify/InventoryItem/1", lbTracked: true, brandQty: 5, lastSyncedQty: null, ...over,
});

test("sets L-Beauty stock to the brand's available quantity", () => {
  const plan = planStockUpdates([row({ mappingId: "a", brandQty: 7 })]);
  assert.deepEqual(plan.updates, [{ mappingId: "a", lbInventoryItemId: "gid://shopify/InventoryItem/1", quantity: 7 }]);
});

test("oversold brand stock (negative) becomes 0, never negative on L-Beauty", () => {
  assert.equal(planStockUpdates([row({ brandQty: -3 })]).updates[0].quantity, 0);
});

test("unchanged quantities are skipped unless forced", () => {
  assert.equal(planStockUpdates([row({ brandQty: 4, lastSyncedQty: 4 })]).updates.length, 0);
  assert.equal(planStockUpdates([row({ brandQty: 4, lastSyncedQty: 4 })]).unchanged, 1);
  assert.equal(planStockUpdates([row({ brandQty: 4, lastSyncedQty: 4 })], true).updates.length, 1);
});

test("brand items without tracking are skipped; L-Beauty untracked items are set but counted", () => {
  const plan = planStockUpdates([
    row({ mappingId: "x", brandQty: null }),
    row({ mappingId: "y", lbTracked: false, brandQty: 2 }),
    row({ mappingId: "z", lbInventoryItemId: null }),
  ]);
  assert.equal(plan.untrackedAtBrand, 1);
  assert.equal(plan.untrackedAtLb, 1);
  assert.equal(plan.missingLbItem, 1);
  assert.deepEqual(plan.updates.map((u) => u.mappingId), ["y"]);
});

test("not-stocked errors are mapped back to the quantity they refer to", () => {
  assert.deepEqual(
    notStockedIndexes([
      { field: ["input", "quantities", "3", "locationId"], code: "ITEM_NOT_STOCKED_AT_LOCATION", message: "x" },
      { field: ["input", "quantities", "1", "locationId"], code: null, message: "The item is not stocked at the location." },
      { field: ["input", "quantities", "0", "quantity"], code: "INVALID_QUANTITY_NEGATIVE", message: "negative" },
    ]),
    [1, 3],
  );
});

test("chunk splits into batches", () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
