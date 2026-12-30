"use client";

import { useEffect, useLayoutEffect } from "react";

import { InlineScript } from "@/components/shared/inline-script";

import { pageSideScript, type Side } from "./side";
import { countSide, sayPageSide } from "./side-store";

/** Drawn by a page about one side (a women's piece or story), so it opens in that side's colours however it is reached. */
export function PageSide({ side }: { side: Side }) {
  useLayoutEffect(() => sayPageSide(side), [side]);
  return (
    <>
      <InlineScript html={pageSideScript(side)} />
      <CountSide side={side} />
    </>
  );
}

/** Drawn by a men's piece or story: counted as his, in whichever colours the shopper is. Draws nothing. */
export function CountSide({ side }: { side: Side }) {
  useEffect(() => countSide(side), [side]);
  return null;
}
