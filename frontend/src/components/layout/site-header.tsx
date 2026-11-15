import { ThemeSwitch } from "@/components/shared/theme-switch";
import { Wordmark } from "@/components/shared/wordmark";
import { SearchButton } from "@/features/search/search-panel";
import type { Site } from "@/lib/api/site";

import { MobileMenu } from "./mobile-menu";
import { NavLink } from "./nav-link";

export function SiteHeader({ site }: { site: Site }) {
  const secondary = site.footer.columns.flatMap((c) => c.links).filter((l) => !site.nav.some((n) => n.href === l.href));

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/80">
      <div className="container-page relative">
        {/* Tablets and up: search and the theme switch sit at the right end of the bar. */}
        <div className="absolute top-1/2 right-(--gutter) hidden -translate-y-1/2 items-center gap-1 md:flex">
          <SearchButton />
          <ThemeSwitch side="bottom" align="end" />
        </div>
        {/* Phones and small tablets: menu, centred wordmark, then search and the theme switch. */}
        <div className="grid h-16 grid-cols-[5.5rem_1fr_5.5rem] items-center md:hidden">
          <MobileMenu brandName={site.brand.name} nav={site.nav} secondary={secondary} />
          <div className="flex justify-center">
            <Wordmark name={site.brand.name} size="sm" />
          </div>
          <div className="flex items-center justify-end">
            <SearchButton />
            <ThemeSwitch side="bottom" align="end" />
          </div>
        </div>

        {/* Tablets and up: wordmark over a centred menu. */}
        <div className="hidden flex-col items-center gap-3 pt-6 pb-1 md:flex">
          <Wordmark name={site.brand.name} tagline={site.brand.tagline} size="md" />
          {site.nav.length > 0 ? (
            <nav aria-label="Main">
              <ul className="flex flex-wrap items-center justify-center gap-x-10 gap-y-1 lg:gap-x-14">
                {site.nav.map((item) => (
                  <li key={item.href}>
                    <NavLink href={item.href} label={item.label} />
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      </div>
    </header>
  );
}
