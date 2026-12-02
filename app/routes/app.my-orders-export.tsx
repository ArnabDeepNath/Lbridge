// Brand: its own L-Beauty orders as CSV (always scoped to the signed-in store).

import type { LoaderFunctionArgs } from "react-router";
import db from "../db.server";
import { authenticateAdminOrLocal, isMarketplaceView } from "../lib/guard.server";
import { isMarketplace } from "../lib/config.server";
import { csvResponse, filterFromUrl, ordersCsv } from "../lib/orders-csv.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const ctx = await authenticateAdminOrLocal(request);
  if (isMarketplaceView(ctx) || isMarketplace(ctx.session.shop)) {
    throw new Response("Use the Brand orders export in L-Beauty Order Bridge.", { status: 400 });
  }
  const brand = await db.brand.findUnique({ where: { shopDomain: ctx.session.shop }, select: { id: true } });
  if (!brand) throw new Response("No L-Beauty orders yet.", { status: 404 });
  const filter = { ...filterFromUrl(new URL(request.url)), brandId: brand.id, includeTests: true };
  const csv = await ordersCsv(filter, { withBrand: false });
  return csvResponse(csv, `l-beauty-orders-${new Date().toISOString().slice(0, 10)}.csv`);
};
