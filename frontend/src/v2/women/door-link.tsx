"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

import { isPlainTap } from "@/lib/plain-tap";
import { HERS } from "@/lib/side/side";
import { chooseSide } from "@/lib/side/side-store";

/** The door's link: her colours open out of its button, as they do out of the switch in the header. */
export function DoorLink(props: Omit<ComponentProps<typeof Link>, "href">) {
  return (
    <Link
      {...props}
      href={HERS.home}
      onClick={(e) => {
        if (isPlainTap(e)) chooseSide("women", (e.currentTarget.querySelector("[data-pill]") ?? e.currentTarget).getBoundingClientRect());
      }}
    />
  );
}
