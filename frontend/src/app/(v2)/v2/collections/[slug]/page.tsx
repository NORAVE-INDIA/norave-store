import { CollectionBody } from "@/features/collections/collection-body";
import { V2_COLLECTION } from "@/v2/collections/dress";

export { generateMetadata } from "@/app/(site)/collections/[slug]/page";

/** One collection in the new store (Phase 19e2): today's page in the new dress, with Offers in its row. */
export default function CollectionPage({ params, searchParams }: PageProps<"/v2/collections/[slug]">) {
  return <CollectionBody params={params} searchParams={searchParams} dress={V2_COLLECTION} />;
}
