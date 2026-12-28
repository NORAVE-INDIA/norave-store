import { Search } from "lucide-react";

import { ThemeSwitch } from "@/components/shared/theme-switch";
import { AccountButton } from "@/features/account/account-button";
import { BagButton } from "@/features/bag/bag-drawer";
import { menuWithShop } from "@/lib/api/collection-query";
import type { Site } from "@/lib/api/site";
import { looksOf } from "@/lib/season";

import { ROUND } from "../look";
import { SearchSheet } from "../search/search-sheet";
import { ReadingLine } from "../season/reading-line";
import { SeasonRibbon } from "../season/ribbon";
import { Categories } from "./categories";
import { SideWordmark } from "./side-wordmark";

/**
 * The new store's header (Phase 19c, design 5 with design 23's computer layout). Phone: the theme switch, the lockup
 * and the account; search and the bag live in the dock. Computer: search left, the lockup centred, the account, bag
 * and theme switch right. The category words sit underneath on both; the collection rings sit under the page's name
 * on the shop and collection pages (v2/collections/rings.tsx).
 */
export function V2Header({ site, signInOn = false }: { site: Site; signInOn?: boolean }) {
  const looks = looksOf(site.season);
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/80 women:supports-[backdrop-filter]:bg-(--frame)">
      <ReadingLine />
      {looks.length > 0 ? <SeasonRibbon words={Object.fromEntries(looks.map((look) => [look, site.season.words[look].ribbon]))} beside={site.women.state !== "off"} /> : null}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-(--gutter) pt-3.5 pb-2 md:pt-5 md:pb-3">
        <div className="flex items-center">
          <div className="md:hidden">
            <ThemeSwitch side="bottom" align="start" className={ROUND} />
          </div>
          <SearchSheet label={site.frame.search_label} placeholder={site.frame.search_placeholder} className={`${ROUND} hidden md:grid`}>
            <Search aria-hidden strokeWidth={1.5} className="size-5" />
          </SearchSheet>
        </div>
        {/* The brand's tagline under the lockup on a phone too, such as Estd 2026 (owner, 9 Dec 2026); a long one
            (up to 40 letters) wraps, centred, instead of pushing on the round buttons. */}
        <SideWordmark name={site.brand.name} tagline={site.brand.tagline} size="sm" className="max-w-44 text-center md:hidden" />
        <SideWordmark name={site.brand.name} tagline={site.brand.tagline} size="md" className="hidden md:flex" />
        <div className="flex items-center justify-end gap-2">
          <AccountButton signInOn={signInOn} className={ROUND} />
          <div className="hidden items-center gap-2 md:flex">
            <BagButton className={ROUND} v2 />
            <ThemeSwitch side="bottom" align="end" className={ROUND} />
          </div>
        </div>
      </div>
      <Categories nav={menuWithShop(site)} hers={site.women.state === "off" ? null : site.women.nav} />
    </header>
  );
}
