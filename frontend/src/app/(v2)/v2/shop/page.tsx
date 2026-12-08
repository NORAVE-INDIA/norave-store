import { ShopBody } from "@/features/collections/shop-body";
import { V2_COLLECTION } from "@/v2/collections/dress";

export { generateMetadata } from "@/app/(site)/shop/page";

/** The shop in the new store (Phase 19e2): today's page in the new dress, with Offers in its row. */
export default function ShopPage({ searchParams }: PageProps<"/v2/shop">) {
  return <ShopBody searchParams={searchParams} dress={V2_COLLECTION} />;
}
