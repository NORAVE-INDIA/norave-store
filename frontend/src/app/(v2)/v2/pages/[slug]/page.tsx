import { contentPage } from "@/features/pages/content-page";

export { generateMetadata } from "@/app/(site)/pages/[slug]/page";

/** A builder page in the new store's sections, without the trending rail: the new store shows it on the home page only. */
export default async function ContentPage({ params }: PageProps<"/v2/pages/[slug]">) {
  return contentPage((await params).slug, "v2");
}
