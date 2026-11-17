import { Suspense } from "react";

import { ShellSkeleton } from "@/components/layout/shell-skeleton";

/** The draft preview. It brings its own frame (the draft's site), so the published store's frame is not used. */
export default function PreviewLayout({ children }: LayoutProps<"/">) {
  return <Suspense fallback={<ShellSkeleton />}>{children}</Suspense>;
}
