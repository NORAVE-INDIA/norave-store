import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { Look } from "@/lib/api/looks";
import { cn } from "@/lib/utils";

import { HER_ARROW, HER_ZOOM } from "../women/kit";

/** The way from the shop to the Lookbook, the size of one card. `shape` is how its photo is cut, `children` its trim. */
export function WornTile({ look, href, shape, sizes, className, children }: { look: Look; href: string; shape: string; sizes: string; className?: string; children?: ReactNode }) {
  return (
    <li className={cn("group relative drop-shadow-(--her-shadow) has-focus-visible:[filter:var(--her-focus)]", className)}>
      <Link href={href} className={cn("relative block h-full min-h-72 overflow-hidden bg-surface outline-none", shape)}>
        {/* The link says where it leads, so the photo adds nothing aloud. */}
        <ProductImage image={{ ...look.image, alt: "" }} sizes={sizes} className={cn("absolute inset-0 size-full object-cover [@media(hover:hover)]:group-hover:scale-[1.035]", HER_ZOOM)} />
        <span className="absolute inset-x-3 bottom-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-(--plate-solid) px-2 text-center text-sm font-medium whitespace-nowrap text-foreground">
          See them worn
          <ArrowRight aria-hidden strokeWidth={1.75} className={HER_ARROW} />
        </span>
      </Link>
      {children}
    </li>
  );
}
