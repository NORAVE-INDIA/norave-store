import { JsonLd } from "@/components/shared/json-ld";
import { loadHome } from "@/lib/api/pages-load";
import { env } from "@/lib/env";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { HERS, SIDE_NAME } from "@/lib/side/side";
import { V2Home } from "@/v2/home/v2-home";
import { herFirstSections } from "@/v2/women/first-sections";
import { herMetadata, loadSiteOrNull } from "@/v2/women/meta";

export const generateMetadata = () => herMetadata("home");

/** The front page of the women's side, for whoever may open it (proxy.ts). */
export default async function WomenPage() {
  const [site, published] = await Promise.all([loadSiteOrNull(), loadHome("women")]);
  if (!site) return null; // the shell shows the right message
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: SIDE_NAME.women, path: HERS.home }], env.NEXT_PUBLIC_SITE_URL)} />
      <V2Home site={site} sections={published.length > 0 ? published : herFirstSections(site)} page="women" side="women" />
    </>
  );
}
