// Public LBridge Directory home: every connected store with listable products.
// Each store links to its own page, where Buy Now goes to that store's Shopify Checkout.

import type { MetaFunction } from "react-router";
import { useLoaderData } from "react-router";
import db from "../db.server";

export const meta: MetaFunction = () => [
  { title: "LBridge Directory | Beauty brands on Shopify" },
  { name: "description", content: "Discover beauty brands and shop their products. Checkout is completed on each brand's own Shopify store." },
];

const listable = { isPublished: true, validationMessages: { equals: [] } } as const;

export const loader = async () => {
  const connections = await db.channelConnection.findMany({
    where: { status: "CONNECTED" },
    select: { shopDomain: true, accountName: true },
    orderBy: { accountName: "asc" },
    take: 500,
  });
  const shops = connections.map((c) => c.shopDomain);
  const [counts, previews] = await Promise.all([
    db.directoryProduct.groupBy({ by: ["shopDomain"], where: { shopDomain: { in: shops }, ...listable }, _count: { _all: true } }),
    db.directoryProduct.findMany({
      where: { shopDomain: { in: shops }, ...listable, imageUrl: { not: null } },
      select: { shopDomain: true, imageUrl: true, title: true },
      orderBy: { productUpdatedAt: "desc" },
      take: 2000,
    }),
  ]);
  const countByShop = new Map(counts.map((c) => [c.shopDomain, c._count._all]));
  const brands = connections
    .map((c) => ({
      shop: c.shopDomain,
      name: c.accountName,
      productCount: countByShop.get(c.shopDomain) ?? 0,
      images: previews.filter((p) => p.shopDomain === c.shopDomain).slice(0, 3),
    }))
    .filter((b) => b.productCount > 0);
  return { brands };
};

export default function DirectoryHome() {
  const { brands } = useLoaderData<typeof loader>();
  return (
    <main style={{ maxWidth: 1180, margin: "0 auto", padding: "40px 22px", fontFamily: "Inter, system-ui, sans-serif", color: "#17212b" }}>
      <header style={{ marginBottom: 32 }}>
        <p style={{ color: "#527064", fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>LBridge Directory</p>
        <h1 style={{ fontSize: 40, margin: "8px 0" }}>Shop beauty brands</h1>
        <p style={{ color: "#5d6872" }}>Browse brands and their products. Every purchase is completed on the brand&apos;s own Shopify checkout.</p>
      </header>

      {brands.length === 0 ? (
        <section style={{ padding: 32, border: "1px solid #dce2e5", borderRadius: 16 }}>
          <h2>No brands listed yet</h2>
          <p>Brands appear here once they connect LBridge and publish products.</p>
        </section>
      ) : (
        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 22 }}>
          {brands.map((brand) => (
            <a
              key={brand.shop}
              href={`/directory/${brand.shop}`}
              style={{ display: "block", border: "1px solid #dce2e5", borderRadius: 16, overflow: "hidden", background: "#fff", color: "inherit", textDecoration: "none" }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 2, background: "#f3f5f6", aspectRatio: "3 / 1" }}>
                {brand.images.map((img, i) => (
                  <img key={i} src={img.imageUrl ?? ""} alt={img.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ))}
              </div>
              <div style={{ padding: 18 }}>
                <h2 style={{ fontSize: 20, margin: "0 0 4px" }}>{brand.name}</h2>
                <p style={{ color: "#5d6872", margin: 0 }}>
                  {brand.productCount} {brand.productCount === 1 ? "product" : "products"}
                </p>
              </div>
            </a>
          ))}
        </section>
      )}
      <footer style={{ marginTop: 40, paddingTop: 20, borderTop: "1px solid #dce2e5", color: "#5d6872", fontSize: 14 }}>
        Payments, taxes, shipping and order confirmation are handled on Shopify by each brand.{" "}
        <a href="/terms" style={{ color: "inherit" }}>Terms</a> · <a href="/privacy" style={{ color: "inherit" }}>Privacy</a>
      </footer>
    </main>
  );
}
