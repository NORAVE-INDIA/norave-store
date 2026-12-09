import type { Metadata } from "next";
import { Suspense } from "react";

import { loadSignInOn } from "@/lib/api/account-load";
import { loadSite } from "@/lib/api/site";
import { FRAME_WORDS } from "@/lib/frame-words";
import { V2BagLoading, V2BagPage } from "@/v2/bag/bag-page";

export const metadata: Metadata = { title: "Your bag", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** The full bag page (Phase 19g1), in the new store only: today's store has the bag sheet alone. */
export default function BagPage() {
  return (
    <Suspense fallback={<V2BagLoading />}>
      <BagBody />
    </Suspense>
  );
}

/** Whether sign in is open is read fresh, so it waits inside the page's own placeholder. */
async function BagBody() {
  const [site, signInOn] = await Promise.all([loadSite(), loadSignInOn()]);
  return <V2BagPage frame={site.state === "ready" ? site.site.frame : FRAME_WORDS} signInOn={signInOn} />;
}
