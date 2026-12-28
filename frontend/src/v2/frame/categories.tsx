"use client";

import { ArrowUpRight } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { HeaderStepRow, useHeaderSteps } from "@/features/checkout/header-steps";
import type { SiteLink } from "@/lib/api/site";
import { HERS } from "@/lib/side/side";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";
import { duration, ease } from "../motion";
import { SideSwitch } from "./side-switch";

/** True when the shopper is on this link's page or one under it. */
export function isHere(path: string, href: string): boolean {
  if (!href.startsWith("/")) return false;
  const h = href.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  return h === "/" ? path === "/" : path === h || path.startsWith(`${h}/`);
}

/**
 * The header's lower row: Mission Control's menu, or checkout's steps while checkout (or sign in from it) is open,
 * one fading into the other.
 */
export function Categories({ nav, hers }: { nav: SiteLink[]; /** the women's side's own menu, once that side is open to anyone */ hers?: SiteLink[] | null }) {
  const path = usePathname() ?? "/";
  const steps = useHeaderSteps(path);
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false} mode="wait">
        {steps ? (
          <m.div key="steps" className="-mb-px" {...FADE}>
            <HeaderStepRow steps={steps} />
          </m.div>
        ) : hers ? (
          // Both menus are in the page, which is the same for everybody; the side on screen shows its own.
          <m.div key="sides" {...FADE} className="[[data-women]_&]:flex [[data-women]_&]:items-center [[data-women]_&]:gap-1.5 [[data-women]_&]:pb-2 md:[[data-women]_&]:grid md:[[data-women]_&]:grid-cols-[1fr_auto_1fr] md:[[data-women]_&]:gap-4">
            <SideSwitch herJournal={hers.some((l) => l.href === HERS.journal)} className="ml-(--gutter) md:justify-self-start" />
            <Menu nav={nav} path={path} beside className="women:hidden" />
            <Menu nav={hers} path={path} beside className="hidden women:block" />
          </m.div>
        ) : nav.length > 0 ? (
          <m.div key="menu" {...FADE}>
            <Menu nav={nav} path={path} />
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}

const FADE = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: duration.tabs, ease: ease.out } },
  exit: { opacity: 0, transition: { duration: duration.press } },
};

/** The menu's words fade out at the ends of the short row a phone leaves them. */
const BESIDE =
  "[[data-women]_&]:mb-0 [[data-women]_&]:min-w-0 max-md:[[data-women]_&]:flex-1 max-md:[[data-women]_&]:[mask-image:linear-gradient(to_right,transparent,black_0.4rem,black_calc(100%-0.75rem),transparent)]";

/**
 * Mission Control's menu as a row of category words: centred on a computer, a sideways scroll on a phone. The page
 * open now is underlined in the highlight; the others draw their line on hover.
 */
function Menu({ nav, path, beside = false, className }: { nav: SiteLink[]; path: string; /** shares its row with Men and Women */ beside?: boolean; className?: string }) {
  const here = useRef<HTMLLIElement>(null);
  // Beside the switch a phone's row is short, so the word for the page open now is brought into view.
  useEffect(() => {
    const el = here.current;
    if (beside) el?.parentElement?.scrollTo({ left: el.offsetLeft - el.parentElement.offsetLeft });
  }, [beside, path]);
  return (
    <nav aria-label="Main" className={cn("-mb-px", className, beside && BESIDE)}>
      <ul
        className={cn(
          "flex gap-6 overflow-x-auto px-(--gutter) [scrollbar-width:none] md:justify-center md:gap-10 lg:gap-14 [&::-webkit-scrollbar]:hidden",
          beside && "max-md:[[data-women]_&]:gap-2.5 max-md:[[data-women]_&]:pr-3 max-md:[[data-women]_&]:pl-1 md:[[data-women]_&]:px-0",
        )}
      >
        {nav.map((item) => {
          const open = isHere(path, item.href);
          const external = item.href.startsWith("https://");
          return (
            <li key={item.href} ref={open ? here : undefined} className="flex-none">
              <Link
                href={item.href}
                aria-current={open ? "page" : undefined}
                {...(external ? { target: "_blank", rel: "noopener noreferrer", "aria-label": `${item.label} (opens in a new tab)` } : {})}
                className={cn(
                  LABEL,
                  "group relative inline-flex min-h-11 items-center outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  open ? "text-foreground" : "text-muted-foreground transition-colors duration-200 hover:text-foreground",
                )}
              >
                {item.label}
                {external ? <ArrowUpRight aria-hidden strokeWidth={1.5} className="ml-1 size-3" /> : null}
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-x-0 bottom-0 h-0.5 origin-center rounded-full transition-transform duration-200 ease-snap",
                    open ? "bg-highlight" : "scale-x-0 bg-foreground group-hover:scale-x-100 group-focus-visible:scale-x-100",
                  )}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
