"use client";

import { useLayoutEffect } from "react";

import { InlineScript } from "@/components/shared/inline-script";

import { pageSideScript, type Side } from "./side";
import { sayPageSide } from "./side-store";

/** Drawn by a page about one side (a women's piece or story), so it opens in that side's colours however it is reached. */
export function PageSide({ side }: { side: Side }) {
  useLayoutEffect(() => sayPageSide(side), [side]);
  return <InlineScript html={pageSideScript(side)} />;
}
