import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";

import { NotFoundBody } from "@/components/layout/not-found-body";
import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { SiteShell } from "@/components/layout/site-shell";
import { env } from "@/lib/env";
import { isV2Marked, V2_MARK_HEADER } from "@/lib/origin-lock";
import { TeamBar } from "@/v2/team-bar";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * An address no page matches (and where the proxy sends a missing product). It is outside the store group, so it
 * brings the store frame itself (today's, or the new store's for a visitor who sees it): header, footer, and the closed
 * store message on unknown addresses.
 */
export default function NotFound() {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Framed />
    </Suspense>
  );
}

/** In the new store's frame when the proxy marked this visitor as one who sees the new store (Phase 19c). */
async function Framed() {
  const v2 = isV2Marked((await headers()).get(V2_MARK_HEADER), env.ORIGIN_SECRET);
  return (
    <>
      {v2 ? <TeamBar /> : null}
      <SiteShell v2={v2}>
        <NotFoundBody />
      </SiteShell>
    </>
  );
}
