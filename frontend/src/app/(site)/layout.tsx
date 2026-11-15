import { Suspense } from "react";

import { ShellSkeleton } from "@/components/layout/shell-skeleton";
import { SiteShell } from "@/components/layout/site-shell";

/** The published store: header, page and footer, or the closed, unpublished and unavailable messages. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <SiteShell>{children}</SiteShell>
    </Suspense>
  );
}
