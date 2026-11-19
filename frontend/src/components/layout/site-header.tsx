// Theme switch hidden (owner, 19 Nov 2026): the store always follows the device theme. To bring it back, uncomment it here and restore the cookie loop in lib/theme/theme.ts.
// import { ThemeSwitch } from "@/components/shared/theme-switch";
import { Wordmark } from "@/components/shared/wordmark";
import { AccountButton } from "@/features/account/account-button";
import { BagButton } from "@/features/bag/bag-drawer";
import { SearchButton } from "@/features/search/search-panel";
import type { Site } from "@/lib/api/site";

import { MobileMenu } from "./mobile-menu";
import { NavLink } from "./nav-link";

/** signInOn: Google sign in is set up, so Sign in shows. Off, a signed in browser still sees its account. */
export function SiteHeader({ site, signInOn = false }: { site: Site; signInOn?: boolean }) {
  const secondary = site.footer.columns.flatMap((c) => c.links).filter((l) => !site.nav.some((n) => n.href === l.href));

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/80">
      <div className="container-page relative">
        {/* Tablets and up: search and the theme switch sit at the right end of the bar. */}
        <div className="absolute top-1/2 right-(--gutter) hidden -translate-y-1/2 items-center gap-1 md:flex">
          <SearchButton />
          <AccountButton signInOn={signInOn} />
          <BagButton />
          {/* <ThemeSwitch side="bottom" align="end" /> */}
        </div>
        {/* Phones and small tablets: menu, centred wordmark, then search, the bag and the theme switch. The two sides
            share the space left over, so the wordmark stays centred whether the bag shows or not. The account sits in
            the menu here, so the bar never gets crowded. */}
        <div className="grid h-16 grid-cols-[1fr_auto_1fr] items-center md:hidden">
          <MobileMenu brandName={site.brand.name} nav={site.nav} secondary={secondary} signInOn={signInOn} />
          <div className="flex justify-center">
            <Wordmark name={site.brand.name} size="sm" />
          </div>
          <div className="flex items-center justify-end">
            <SearchButton />
            <BagButton />
            {/* <ThemeSwitch side="bottom" align="end" /> */}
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
