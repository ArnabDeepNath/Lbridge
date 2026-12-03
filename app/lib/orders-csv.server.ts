// Order / packing-list CSV: one row per order line, newest orders first.
// Customer addresses are not stored after an order reaches the brand, so the
// export carries items, quantities, status and tracking (open the order in
// Shopify for the address).

import type { BrandOrderStatus, Prisma } from "@prisma/client";
import db from "../db.server";
import { toCsv } from "./core/csv.ts";
import { fromMinor } from "./core/money.ts";

export interface OrderCsvFilter {
  brandId?: string;
  status?: string;
  from?: Date;
  to?: Date; // exclusive
  includeTests?: boolean;
}

const STATUSES: BrandOrderStatus[] = [
  "PENDING", "TRANSFERRED", "PARTIALLY_FULFILLED", "FULFILLED", "FAILED", "LB_CANCELLED", "BRAND_CANCELLED", "CANCELLED",
];

export function filterFromUrl(url: URL): OrderCsvFilter {
  const day = (v: string | null, plus = 0) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
    return new Date(new Date(`${v}T00:00:00Z`).getTime() + plus);
  };
  return {
    brandId: url.searchParams.get("brand") || undefined,
    status: url.searchParams.get("status") || undefined,
    from: day(url.searchParams.get("from")),
    to: day(url.searchParams.get("to"), 86_400_000),
    includeTests: url.searchParams.get("tests") === "1",
  };
}

export async function ordersCsv(filter: OrderCsvFilter, opts: { withBrand: boolean }): Promise<string> {
  const where: Prisma.BrandOrderWhereInput = {
    ...(filter.brandId ? { brandId: filter.brandId } : {}),
    ...(filter.status && STATUSES.includes(filter.status as BrandOrderStatus) ? { status: filter.status as BrandOrderStatus } : {}),
    ...(filter.from || filter.to ? { createdAt: { ...(filter.from ? { gte: filter.from } : {}), ...(filter.to ? { lt: filter.to } : {}) } } : {}),
    ...(filter.includeTests ? {} : { isTest: false }),
  };
  const orders = await db.brandOrder.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 20_000,
    include: {
      brand: { select: { name: true } },
      lines: true,
      fulfillments: { select: { trackingCompany: true, trackingNumber: true, status: true } },
    },
  });

  const header = [
    ...(opts.withBrand ? ["Brand"] : []),
    "L-Beauty order", "Brand order", "Created", "Status", "SKU", "Product", "Quantity", "Shipped", "Refunded",
    "Line total", "Currency", "Tracking",
  ];
  const rows: unknown[][] = [header];
  for (const o of orders) {
    const tracking = o.fulfillments
      .filter((f) => f.status !== "cancelled" && f.trackingNumber)
      .map((f) => `${f.trackingCompany ? `${f.trackingCompany} ` : ""}${f.trackingNumber}`)
      .join("; ");
    for (const l of o.lines) {
      rows.push([
        ...(opts.withBrand ? [o.brand.name] : []),
        o.lbOrderName, o.brandOrderName ?? "", o.createdAt.toISOString().slice(0, 10), o.status,
        l.sku, l.title, l.quantity, l.fulfilledQty, l.refundedQty, fromMinor(l.lineTotalMinor), o.currency, tracking,
      ]);
    }
  }
  return toCsv(rows);
}

export function csvResponse(csv: string, filename: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "-")}"`,
      "Cache-Control": "no-store",
    },
  });
}
