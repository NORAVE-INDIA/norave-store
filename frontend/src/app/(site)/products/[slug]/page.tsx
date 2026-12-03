import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/shared/json-ld";
import { LoadFailed } from "@/components/layout/load-failed";
import { ProductDetail } from "@/features/products/product-detail";
import { loadPageList } from "@/lib/api/pages-load";
import { loadProduct } from "@/lib/api/products-load";
import { env } from "@/lib/env";
import { loadSite } from "@/lib/api/site";
import { breadcrumbJsonLd, productJsonLd, questionsJsonLd } from "@/lib/seo/json-ld";
import { productSearch, shareImages, socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadProduct(slug);
  if (result.state !== "ready") return { title: "Product", robots: { index: false }, openGraph: null, twitter: null };
  const { product } = result;
  const site = await loadSite();
  const { title, description } = productSearch(product);
  const url = `/products/${product.slug}`;
  return {
    title,
    description: description || undefined,
    alternates: { canonical: url },
    ...socialMetadata({
      siteName: site.state === "ready" ? site.site.brand.name : product.name,
      title,
      description,
      url,
      images: shareImages(product.images),
    }),
  };
}

/** A size or colour named once in the page address, else nothing. */
const named = (v: string | string[] | undefined) => (typeof v === "string" && v.length <= 40 ? v : undefined);

export default async function ProductPage({ params, searchParams }: PageProps<"/products/[slug]">) {
  const [{ slug }, picks] = await Promise.all([params, searchParams]);
  const result = await loadProduct(slug);
  if (result.state === "missing") notFound();
  if (result.state === "unavailable") return <LoadFailed title="This product could not load." />;
  const { product } = result;
  const [site, pages] = await Promise.all([loadSite(), loadPageList()]);
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const brand = site.state === "ready" ? site.site.brand.name : "";
  const home = product.collections[0];
  const trail = [
    { name: "Home", path: "/" },
    ...(home ? [{ name: home.name, path: `/collections/${home.slug}` }] : []),
    { name: product.name, path: `/products/${product.slug}` },
  ];
  return (
    <>
      <JsonLd data={productJsonLd(product, { brand, siteUrl })} />
      <JsonLd data={breadcrumbJsonLd(trail, siteUrl)} />
      {product.questions.length ? <JsonLd data={questionsJsonLd(product, siteUrl)} /> : null}
      <ProductDetail
        product={product}
        choice={{ size: named(picks.size), colour: named(picks.colour) }}
        sizeGuide={pages.some((p) => p.slug === "size-guide")}
        preorderGuide={pages.some((p) => p.slug === "pre-orders")}
        notify={site.state === "ready" ? site.site.notify : undefined}
      />
    </>
  );
}
