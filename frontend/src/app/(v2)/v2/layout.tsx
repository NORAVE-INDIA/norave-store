import { Suspense } from "react";

import { SiteShell } from "@/components/layout/site-shell";
import { V2ShellSkeleton } from "@/v2/frame/shell-skeleton";
import { TeamBar } from "@/v2/team-bar";

/**
 * The new store (Phase 19), served under the public addresses by proxy.ts when Mission Control's switch says so.
 * Its own frame from step 19c (header, dock, colours); the pages inside are today's until their steps, with the
 * team's line on top while only team devices see it.
 */
export default function V2Layout({ children }: LayoutProps<"/v2">) {
  return (
    <Suspense fallback={<V2ShellSkeleton />}>
      <TeamBar />
      <SiteShell v2>{children}</SiteShell>
    </Suspense>
  );
}
