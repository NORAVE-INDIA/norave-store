import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/shared/json-ld";
import { RetryButton } from "@/components/layout/retry-button";
import { ProductDetail } from "@/features/products/product-detail";
import { loadProduct } from "@/lib/api/products-load";
import { env } from "@/lib/env";
import { loadSite } from "@/lib/api/site";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo/json-ld";
import { plainDescription, shareImages, socialMetadata } from "@/lib/seo/meta";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadProduct(slug);
  if (result.state !== "ready") return { title: "Product", robots: { index: false }, openGraph: null, twitter: null };
  const { product } = result;
  const site = await loadSite();
  const description = plainDescription(product.description);
  const url = `/products/${product.slug}`;
  return {
    title: product.name,
    description: description || undefined,
    alternates: { canonical: url },
    ...socialMetadata({
      siteName: site.state === "ready" ? site.site.brand.name : product.name,
      title: product.name,
      description,
      url,
      images: shareImages(product.images),
    }),
  };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const result = await loadProduct(slug);
  if (result.state === "missing") notFound();
  if (result.state === "unavailable") {
    return (
      <section className="container-page flex flex-1 flex-col items-center justify-center gap-6 py-24 text-center">
        <h1 className="font-luxe text-4xl text-ink">This product could not load.</h1>
        <p className="text-muted-foreground">Please try again in a moment.</p>
        <RetryButton />
      </section>
    );
  }
  const { product } = result;
  const site = await loadSite();
  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  const brand = site.state === "ready" ? site.site.brand.name : "";
  return (
    <>
      <JsonLd data={productJsonLd(product, { brand, siteUrl })} />
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: product.name, path: `/products/${product.slug}` }], siteUrl)} />
      <ProductDetail product={product} />
    </>
  );
}
