import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RetryButton } from "@/components/layout/retry-button";
import { ProductDetail } from "@/features/products/product-detail";
import { loadProduct } from "@/lib/api/products-load";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadProduct(slug);
  if (result.state !== "ready") return { title: "Product", robots: { index: false } };
  const { product } = result;
  return {
    title: product.name,
    description: product.description.slice(0, 160) || undefined,
    alternates: { canonical: `/products/${product.slug}` },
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
  return <ProductDetail product={result.product} />;
}
