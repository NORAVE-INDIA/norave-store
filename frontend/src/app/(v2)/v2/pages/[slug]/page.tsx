import { contentPage } from "@/features/pages/content-page";

export { generateMetadata } from "@/app/(site)/pages/[slug]/page";

/** Today's page on today's insides (redrawn in 19d2), without the trending rail: the new store shows it on the home page only. */
export default async function ContentPage({ params }: PageProps<"/v2/pages/[slug]">) {
  return contentPage((await params).slug, false);
}
