-- Brand fulfilment location, inventory sync and order email settings.
ALTER TABLE "Brand" ADD COLUMN "fulfillmentLocationId" TEXT;
ALTER TABLE "Brand" ADD COLUMN "fulfillmentLocationName" TEXT;
ALTER TABLE "Brand" ADD COLUMN "inventorySync" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Brand" ADD COLUMN "lbLocationId" TEXT;
ALTER TABLE "Brand" ADD COLUMN "lastInventorySyncAt" TIMESTAMP(3);
ALTER TABLE "Brand" ADD COLUMN "inventorySyncReport" JSONB;
ALTER TABLE "Brand" ADD COLUMN "emailOrders" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Brand" ADD COLUMN "orderEmail" TEXT;

-- Inventory sync bookkeeping per matched variant.
ALTER TABLE "VariantMapping" ADD COLUMN "brandInventoryItemId" TEXT;
ALTER TABLE "VariantMapping" ADD COLUMN "lbInventoryItemId" TEXT;
ALTER TABLE "VariantMapping" ADD COLUMN "lastSyncedQty" INTEGER;
CREATE INDEX "VariantMapping_brandInventoryItemId_idx" ON "VariantMapping"("brandInventoryItemId");
