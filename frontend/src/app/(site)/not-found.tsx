import type { Metadata } from "next";

import { NotFoundBody } from "@/components/layout/not-found-body";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false }, openGraph: null, twitter: null };

/** A page inside the store that is missing: the store frame is already around it. */
export default function NotFound() {
  return <NotFoundBody />;
}
