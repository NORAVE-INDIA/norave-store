import type { Metadata } from "next";

import { ProductPageBody } from "@/features/products/product-page-body";
import { loadProduct } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";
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
      product: true,
    }),
  };
}

export default function ProductPage({ params, searchParams }: PageProps<"/products/[slug]">) {
  return <ProductPageBody params={params} searchParams={searchParams} />;
}
