import type { Metadata } from "next";
import { Suspense } from "react";

import { NotFoundBody } from "@/components/layout/not-found-body";
import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { SiteShell } from "@/components/layout/site-shell";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/**
 * An address no page matches (and where the proxy sends a missing product). It is outside the store group, so it
 * brings the store frame itself: header, footer, and the closed store message on unknown addresses.
 */
export default function NotFound() {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <SiteShell>
        <NotFoundBody />
      </SiteShell>
    </Suspense>
  );
}
