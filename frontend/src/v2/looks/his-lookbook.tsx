import { lookbookLabel } from "@/lib/api/collection-query";
import type { Look } from "@/lib/api/looks";
import { loadSiteOrNull } from "@/v2/women/meta";

import { HisLook } from "./his-look";
import { LookbookPage } from "./lookbook-page";

/** The page of every men's look: the Lookbook in the menu, and the one a share link opens. */
export async function HisLookbook({ looks }: { looks: Look[] }) {
  return <LookbookPage title={lookbookLabel(await loadSiteOrNull())} note="Press a silver mark to see the piece." looks={looks} Look={HisLook} titleClass="font-luxe leading-[0.95] font-light text-balance text-foreground" shop="/shop" />;
}
