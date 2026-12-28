"use client";

import { Wordmark } from "@/components/shared/wordmark";
import { HERS } from "@/lib/side/side";
import { useSide } from "@/lib/side/side-store";

/** The header's lockup, leading to the front page of the side on screen. */
export function SideWordmark(props: Omit<React.ComponentProps<typeof Wordmark>, "href">) {
  return <Wordmark {...props} href={useSide() === "women" ? HERS.home : "/"} />;
}
