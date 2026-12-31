"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { isPlainTap } from "@/lib/plain-tap";
import { acrossHref, type Side, SIDE_NAME } from "@/lib/side/side";
import { chooseSide, useSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";

import { LABEL } from "../look";
import { spring } from "../motion";

type Props = { /** every page the two menus lead to, so a Lookbook or Journal leads to the other side's only when it is there */ menus: readonly string[]; className?: string };

/**
 * Men or Women, in the header on every page (WOMENS-STORE-PLAN.md, section 5), for whoever may see both. Two links, so
 * each side can be opened in a new tab and Back works; the ink pill slides to the one tapped, and only then
 * (`layoutDependency`: a new page's jump to its top once sent it flying up the screen), and the other side's colours
 * open out of it. The mark is the house diamond, in her colours for hers.
 */
export function SideSwitch(props: Props) {
  // The address's own picks (what was searched for) come along to the other side; reading them waits in its own Suspense.
  return (
    <Suspense fallback={<Pair {...props} search="" />}>
      <WithAddress {...props} />
    </Suspense>
  );
}

function WithAddress(props: Props) {
  return <Pair {...props} search={useSearchParams()?.toString() ?? ""} />;
}

const SIDES: readonly Side[] = ["men", "women"];

function Pair({ menus, className, search }: Props & { search: string }) {
  const side = useSide();
  const path = usePathname() ?? "/";
  const reduce = useReducedMotion();
  return (
    <nav aria-label="Men or Women" className={cn("hidden flex-none rounded-full border border-border bg-card/55 p-1 [[data-women]_&]:flex", className)}>
      {SIDES.map((s) => {
        const on = s === side;
        return (
          <Link
            key={s}
            href={acrossHref(s, path, search, menus)}
            aria-current={on ? "true" : undefined}
            onClick={(e) => {
              if (isPlainTap(e)) chooseSide(s, e.currentTarget.getBoundingClientRect());
            }}
            className={cn(
              LABEL,
              // Taller to the finger than it looks: 34 pixels drawn, 46 to tap.
              "relative isolate inline-flex h-8.5 items-center gap-1.5 rounded-full px-2 outline-none transition-[color,scale] duration-200 ease-snap before:absolute before:inset-x-0 before:-inset-y-1.5 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring md:gap-2 md:px-3",
              on ? "text-background" : "text-foreground/80 hover:text-foreground",
            )}
          >
            {on ? <motion.span aria-hidden layoutId="side-pill" layoutDependency={side} transition={reduce ? { duration: 0 } : spring.dock} className="absolute inset-0 -z-10 rounded-full bg-foreground" /> : null}
            <span aria-hidden className={cn("size-1.5 rotate-45", s === "women" ? "her-mark" : "bg-current")} />
            {SIDE_NAME[s]}
          </Link>
        );
      })}
    </nav>
  );
}
