import { ProductPageBody } from "@/features/products/product-page-body";
import { V2_PRODUCT } from "@/v2/product/dress";

export { generateMetadata } from "@/app/(site)/products/[slug]/page";

/** One piece in the new store (Phase 19f1): rounded photos, the kit price, the button held in reach on a phone. */
export default function ProductPage({ params, searchParams }: PageProps<"/v2/products/[slug]">) {
  return <ProductPageBody params={params} searchParams={searchParams} dress={V2_PRODUCT} />;
}
