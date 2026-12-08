import type { Metadata } from "next";

import { ShareRoute } from "@/features/share/share-body";

// A private address: never in search results, and the key never leaves in a referrer.
export const metadata: Metadata = {
  title: "Shared with you",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  // A private link pasted in a chat shows no preview card.
  openGraph: null,
  twitter: null,
};

/** A share link (Phase 17b) in today's look: the gate, an ended link, or the shared lookbook or collection. */
export default function SharePageRoute(props: PageProps<"/s/[key]">) {
  return <ShareRoute {...props} />;
}
