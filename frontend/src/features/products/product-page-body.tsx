import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { loadCollection } from "@/lib/api/collections-load";
import { loadArrival } from "@/lib/api/delivery-load";
import { loadPageList } from "@/lib/api/pages-load";
import type { ProductCard } from "@/lib/api/products";
import { loadProduct } from "@/lib/api/products-load";
import { buyersFit } from "@/lib/api/reviews";
import { loadReviews } from "@/lib/api/reviews-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, productJsonLd, productTags, questionsJsonLd, RETURNS_PAGE } from "@/lib/seo/json-ld";

import { CountSide, PageSide } from "@/lib/side/page-side";
import { HERS, isSide, type Side } from "@/lib/side/side";

import { type ProductDress, ProductDetail } from "./product-detail";
import { ProductReviews } from "./product-reviews";

/** A size or colour named once in the page address, else nothing. */
const named = (v: string | string[] | undefined) => (typeof v === "string" && v.length <= 40 ? v : undefined);

/** How many other pieces of its collection a product page shows. */
const MORE = 4;

/**
 * Up to four other pieces of the collection, from its first page as the collection shows it; none when it cannot load.
 * The pieces already shown under Wear it with (U4) are left out, so no piece is offered twice, and a piece made for men
 * or for women is followed by pieces of its own side.
 */
async function morePieces(collection: string, skip: ReadonlySet<string>, side: Promise<Side | null>): Promise<ProductCard[]> {
  const result = await loadCollection(collection, "", (await side) ?? undefined);
  return result.state === "ready" ? result.page.products.filter((p) => !skip.has(p.slug)).slice(0, MORE) : [];
}

/** The photo named in the address as ?photo=3 (counted from 1), from 0; the first for anything else. */
export function photoAt(value: string | string[] | undefined, count: number): number {
  const n = typeof value === "string" && /^\d{1,3}$/.test(value) ? Number(value) : 0;
  return n >= 1 && n <= count ? n - 1 : 0;
}

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  dress?: ProductDress;
};

/** One product page with its structured data; today's or the new store's by its dress. */
export async function ProductPageBody({ params, searchParams, dress }: Props) {
  const [{ slug }, picks] = await Promise.all([params, searchParams]);
  const result = await loadProduct(slug);
  if (result.state === "missing") notFound();
  if (result.state === "unavailable") return <LoadFailed title="This product could not load." />;
  const { product: found } = result;
  const home = found.collections[0];
  const loading = loadSite();
  // The side it belongs to, once everyone can reach both; a piece for everyone has none.
  const side = loading.then((s): Side | null => (s.state === "ready" && s.site.women.state === "everyone" && isSide(found.made_for) ? found.made_for : null));
  const [site, pages, more, arrival, reviews] = await Promise.all([
    loading,
    loadPageList(),
    dress?.More && home ? morePieces(home.slug, new Set([found.slug, ...found.pairs.map((p) => p.slug)]), side) : [],
    // Read for every dress: the product data says how long delivery takes (U2).
    loadArrival(),
    loadReviews(found.slug),
  ]);
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const ready = site.state === "ready" ? site.site : null;
  // A women's look is part of her side, so it waits until that is open.
  const womenOpen = ready !== null && ready.women.state !== "off";
  const product = womenOpen ? found : { ...found, lookbook: found.lookbook.filter((l) => l.side !== "women") };
  const hers = (await side) === "women";
  const trail = [
    { name: "Home", path: hers ? HERS.home : "/" },
    ...(home ? [{ name: home.name, path: `/collections/${home.slug}` }] : []),
    { name: product.name, path: `/products/${product.slug}` },
  ];
  const faq = questionsJsonLd(product.questions, `${siteUrl.replace(/\/$/, "")}/products/${product.slug}`);
  return (
    <>
      {/* shortcut: Next's own tags cannot say product, so these reach a crawler in the head or just after it; move them to the edge if a real pin shows no price. */}
      {productTags(product).map(([property, content]) => (
        <meta key={property} property={property} content={content} />
      ))}
      <JsonLd
        data={productJsonLd(product, { brand: ready?.brand.name ?? "", siteUrl, reviews, arrival, returns: pages.some((p) => p.slug === RETURNS_PAGE) })}
      />
      <JsonLd data={breadcrumbJsonLd(trail, siteUrl)} />
      {faq ? <JsonLd data={faq} /> : null}
      {womenOpen && product.made_for === "women" ? <PageSide side="women" /> : null}
      {product.made_for === "men" ? <CountSide side="men" /> : null}
      <ProductDetail
        product={product}
        choice={{ size: named(picks.size), colour: named(picks.colour) }}
        start={photoAt(picks.photo, product.images.length)}
        sizeGuide={pages.some((p) => p.slug === "size-guide")}
        preorderGuide={pages.some((p) => p.slug === "pre-orders")}
        notify={ready?.notify}
        frame={ready?.frame}
        pages={pages}
        more={more}
        arrival={arrival}
        buyersFit={reviews ? buyersFit(reviews.fit) : ""}
        reviews={reviews ? <ProductReviews key={product.slug} slug={product.slug} name={product.name} first={reviews} /> : null}
        side={await side}
        dress={dress}
      />
    </>
  );
}
