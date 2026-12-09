import { Ornament } from "@/components/shared/ornament";
import { V2_LABEL, V2_TITLE } from "@/components/shared/solid-button";
import { ThemeSwitch } from "@/components/shared/theme-switch";
import { Wordmark } from "@/components/shared/wordmark";
import type { Site } from "@/lib/api/site";
import { ROUND } from "@/v2/look";
import { v2CSS } from "@/v2/palette";

import { siteStyleCSS } from "./site-frame";

/**
 * A full page message sits outside the store's frame, so it brings the site's fonts (when the site is known) and, in the
 * new store, the new store's colours itself.
 */
export function StatusLook({ site, v2 }: { site: Site | null; v2: boolean }) {
  const fonts = site ? siteStyleCSS(site) : null;
  return (
    <>
      {fonts ? <style>{fonts}</style> : null}
      {v2 ? <style>{v2CSS(site?.theme.accent ?? "red")}</style> : null}
    </>
  );
}

type StatusPageProps = {
  /** The brand name from Mission Control: shows the lockup, leading home, in place of the bare diamond. */
  brand?: string;
  eyebrow?: string;
  title: React.ReactNode;
  body: React.ReactNode;
  action?: React.ReactNode;
  reference?: string;
  /** The new store's look (Phase 19c): its colours, pill buttons and the round theme switch. */
  v2?: boolean;
};

/**
 * Full page message used when there is no store content to show: not yet
 * published, closed from Mission Control (opening soon or back shortly), the
 * service is unreachable, or an unexpected error.
 */
export function StatusPage({ brand, eyebrow, title, body, action, reference, v2 = false }: StatusPageProps) {
  return (
    <main id="main" data-store={v2 ? "v2" : undefined} className="flex min-h-dvh flex-col">
      <div className="container-page flex flex-1 flex-col items-center justify-center py-20 text-center">
        {brand ? <Wordmark name={brand} size="sm" className="mb-10" /> : <span aria-hidden className="mb-10 size-2 rotate-45 bg-ink" />}
        {eyebrow ? <p className={`tracking-label mb-6 text-[0.7rem] uppercase text-muted-foreground ${V2_LABEL}`}>{eyebrow}</p> : null}
        <h1 className={`max-w-2xl font-display text-[clamp(2rem,6vw,3.75rem)] leading-tight text-balance text-ink ${V2_TITLE}`}>{title}</h1>
        <Ornament className="my-8" />
        <div className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground">{body}</div>
        {action ? <div className="mt-10">{action}</div> : null}
        {/* The new store keeps to its brand fonts, so the reference is in the body face there. */}
        {reference ? <p className="mt-8 font-mono text-[0.7rem] text-muted-foreground v2:font-sans v2:tabular-nums">Reference {reference}</p> : null}
      </div>
      <div className="container-page flex justify-center pb-8">
        <ThemeSwitch side="top" align="center" className={v2 ? ROUND : undefined} />
      </div>
    </main>
  );
}
