// L-Beauty: brand order / packing-list CSV, using the Brand orders filters
// (?brand=&status=&from=YYYY-MM-DD&to=YYYY-MM-DD&tests=1).

import type { LoaderFunctionArgs } from "react-router";
import { requireMarketplace } from "../lib/guard.server";
import { csvResponse, filterFromUrl, ordersCsv } from "../lib/orders-csv.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await requireMarketplace(request);
  const csv = await ordersCsv(filterFromUrl(new URL(request.url)), { withBrand: true });
  return csvResponse(csv, `l-beauty-brand-orders-${new Date().toISOString().slice(0, 10)}.csv`);
};
