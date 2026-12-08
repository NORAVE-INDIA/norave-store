import { LoadingScreen } from "@/components/layout/loading-screen";
import { ProductDetailSkeleton } from "@/features/products/product-detail";
import { V2_PRODUCT } from "@/v2/product/dress";

/** A piece in the new store while it loads: the same placeholder in the new layout, its shapes rounded. */
export default function Loading() {
  return (
    <LoadingScreen>
      <ProductDetailSkeleton layout={V2_PRODUCT.layout} />
    </LoadingScreen>
  );
}
