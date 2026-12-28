"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useLayoutEffect } from "react";

import type { WomenState } from "./side";
import { settleSide } from "./side-store";

/** Keeps the page in its side's colours as the shopper moves through the store. Draws nothing. */
export function SideKeeper({ state }: { state: WomenState }) {
  const path = usePathname() ?? "/";
  const said = useSearchParams()?.get("for") ?? null;
  useLayoutEffect(() => settleSide(state, path, said), [state, path, said]);
  return null;
}
