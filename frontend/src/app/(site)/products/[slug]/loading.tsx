import { LoadingScreen } from "@/components/layout/loading-screen";
import { ProductDetailSkeleton } from "@/features/products/product-detail";

export default function Loading() {
  return (
    <LoadingScreen>
      <ProductDetailSkeleton />
    </LoadingScreen>
  );
}
