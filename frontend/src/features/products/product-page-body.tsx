import { notFound } from "next/navigation";

import { LoadFailed } from "@/components/layout/load-failed";
import { JsonLd } from "@/components/shared/json-ld";
import { loadPageList } from "@/lib/api/pages-load";
import { loadProduct } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";
import { env } from "@/lib/env";
import { breadcrumbJsonLd, productJsonLd, questionsJsonLd } from "@/lib/seo/json-ld";

import { type ProductDress, ProductDetail } from "./product-detail";

/** A size or colour named once in the page address, else nothing. */
const named = (v: string | string[] | undefined) => (typeof v === "string" && v.length <= 40 ? v : undefined);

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
  const { product } = result;
  const [site, pages] = await Promise.all([loadSite(), loadPageList()]);
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const ready = site.state === "ready" ? site.site : null;
  const home = product.collections[0];
  const trail = [
    { name: "Home", path: "/" },
    ...(home ? [{ name: home.name, path: `/collections/${home.slug}` }] : []),
    { name: product.name, path: `/products/${product.slug}` },
  ];
  const faq = questionsJsonLd(product, siteUrl);
  return (
    <>
      <JsonLd data={productJsonLd(product, { brand: ready?.brand.name ?? "", siteUrl })} />
      <JsonLd data={breadcrumbJsonLd(trail, siteUrl)} />
      {faq ? <JsonLd data={faq} /> : null}
      <ProductDetail
        product={product}
        choice={{ size: named(picks.size), colour: named(picks.colour) }}
        sizeGuide={pages.some((p) => p.slug === "size-guide")}
        preorderGuide={pages.some((p) => p.slug === "pre-orders")}
        notify={ready?.notify}
        frame={ready?.frame}
        pages={pages}
        dress={dress}
      />
    </>
  );
}
