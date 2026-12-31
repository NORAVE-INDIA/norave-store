import type { Metadata } from "next";

import { JsonLd } from "@/components/shared/json-ld";
import { lookbookLabel } from "@/lib/api/collection-query";
import { getLooks } from "@/lib/api/looks";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { plainDescription, shareImages, socialMetadata } from "@/lib/seo/meta";
import { HIS_LOOKBOOK } from "@/lib/side/side";
import { HisLookbook } from "@/v2/looks/his-lookbook";
import { loadSiteOrNull } from "@/v2/women/meta";

/** Its own words in search: the looks' own lines, as the women's Lookbook does. */
export async function generateMetadata(): Promise<Metadata> {
  const [site, looks] = await Promise.all([loadSiteOrNull(), getLooks("men")]);
  const title = `${lookbookLabel(site)} for men`;
  const description = plainDescription(looks.map((l) => l.line).join(" ")) || site?.seo.description || "";
  return {
    title,
    description: description || undefined,
    alternates: { canonical: HIS_LOOKBOOK },
    ...socialMetadata({ siteName: site?.brand.name ?? title, title, description, url: HIS_LOOKBOOK, images: shareImages(looks.slice(0, 1).map((l) => l.image)) }),
  };
}

/** Every men's look, told whole. */
export default async function LookbookRoute() {
  const [site, looks] = await Promise.all([loadSiteOrNull(), getLooks("men")]);
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: lookbookLabel(site), path: HIS_LOOKBOOK }], env.NEXT_PUBLIC_SITE_URL)} />
      <HisLookbook looks={looks} />
    </>
  );
}
