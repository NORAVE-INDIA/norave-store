"use client";

import { usePathname } from "next/navigation";

/** The full footer on every page, and checkout's own on checkout. Both are drawn on the server; this only picks. */
export function FooterForPage({ children, checkout }: { children: React.ReactNode; checkout: React.ReactNode }) {
  return usePathname().startsWith("/checkout") ? checkout : children;
}
