import { JsonLd } from "@/components/shared/json-ld";
import { herLabel } from "@/lib/api/collection-query";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { HERS, SIDE_NAME } from "@/lib/side/side";
import { HerLookbook } from "@/v2/women/looks/her-lookbook";
import { HER_NAMES, herMetadata, loadSiteOrNull } from "@/v2/women/meta";

export const generateMetadata = () => herMetadata("lookbook");

/** Every women's look, told whole. */
export default async function WomenLookbookPage() {
  const title = herLabel(await loadSiteOrNull(), HERS.lookbook, HER_NAMES.lookbook);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: SIDE_NAME.women, path: HERS.home }, { name: title, path: HERS.lookbook }], env.NEXT_PUBLIC_SITE_URL)} />
      <HerLookbook title={title} />
    </>
  );
}
