import { Suspense } from "react";

import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { SiteShell } from "@/components/layout/site-shell";
import { TeamBar } from "@/v2/team-bar";

/**
 * The new store (Phase 19), served under the public addresses by proxy.ts when Mission Control's switch says so.
 * Until step 19c draws its own frame it wears today's, with the team's line on top.
 */
export default function V2Layout({ children }: LayoutProps<"/v2">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <TeamBar />
      <SiteShell>{children}</SiteShell>
    </Suspense>
  );
}
