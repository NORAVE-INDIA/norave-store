import { CollectionsBody } from "@/features/collections/collections-body";
import { V2_COLLECTIONS } from "@/v2/collections/list";

export { generateMetadata } from "@/app/(site)/collections/page";

/** Every collection in the new store (Phase 19e3): rounded photo cards, a piece's photo where a collection has no cover. */
export default async function CollectionsPage({ searchParams }: PageProps<"/v2/collections">) {
  return <CollectionsBody dress={V2_COLLECTIONS} said={(await searchParams).for} />;
}
