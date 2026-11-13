"use client";

import { memo } from "react";

import { ProductImage } from "@/components/shared/product-image";
import type { ProductImage as Img } from "@/lib/api/products";
import type { TrendingItem } from "@/lib/api/trending";
import { cn } from "@/lib/utils";

import { HangTag, LeatherHanger, LeatherStrap } from "./clothing-hardware";
import { PERSPECTIVE, REST } from "./clothing-physics";

/** The elements of one piece the rail moves every frame. */
export type PieceParts = {
  slot: HTMLButtonElement | null;
  swing: HTMLSpanElement | null;
  turn: HTMLSpanElement | null;
  side: HTMLSpanElement | null;
  tag: HTMLSpanElement | null;
};

export const emptyParts = (): PieceParts => ({ slot: null, swing: null, turn: null, side: null, tag: null });

const SIZES = "(min-width: 768px) 16rem, 60vw";

/** A cut-out hangs free below the hanger or the strap's ring; on a hanger it starts just under the shoulders. */
function Cutout({ image, hanger }: { image: Img; hanger: boolean }) {
  return (
    <span className={cn("pointer-events-none absolute inset-x-0 bottom-0 block", hanger ? "top-[8%]" : "top-[25%]")}>
      <ProductImage image={{ ...image, alt: "" }} sizes={SIZES} className="size-full object-contain object-top drop-shadow-[0_10px_14px_color-mix(in_oklab,var(--foreground)_22%,transparent)] [filter:brightness(var(--shade,1))]" />
    </span>
  );
}

/** A piece without a cut-out hangs as its normal photo in a stitched dark leather frame. */
function Framed({ image }: { image: Img | null }) {
  return (
    <span className="pointer-events-none absolute inset-x-[12%] top-[25%] block aspect-[4/5] rounded-[4px] bg-leather-dark p-[5%] shadow-[0_12px_18px_color-mix(in_oklab,var(--foreground)_22%,transparent)]">
      <span className="relative block size-full overflow-hidden rounded-[2px] outline outline-1 outline-offset-2 outline-dashed outline-background/35">
        {image ? <ProductImage image={{ ...image, alt: "" }} sizes={SIZES} className="size-full object-cover [filter:brightness(var(--shade,1))]" /> : <span className="block size-full bg-surface" />}
      </span>
    </span>
  );
}

type Props = {
  item: TrendingItem;
  index: number;
  uid: string;
  tag: string;
  register: (index: number, parts: Partial<PieceParts>) => void;
};

/**
 * One piece on the clothing rail. It rests turned side-on; the rail turns it to face you, swings it on its hook
 * and slides it along by writing straight to these elements. The back face shows when a piece is turned round.
 */
export const ClothingPiece = memo(function ClothingPiece({ item, index, uid, tag, register }: Props) {
  const rail = item.rail;
  const hanger = rail?.hang === "hanger";
  const Hardware = hanger ? LeatherHanger : LeatherStrap;
  const front = rail?.front ?? null;
  const back = rail?.back ?? front;
  return (
    <span ref={(n) => register(index, { swing: n })} className="absolute inset-0 origin-[50%_1.3%]">
      {rail?.side ? (
        <span ref={(n) => register(index, { side: n })} data-face="side" className="absolute inset-0 opacity-0">
          <Hardware uid={uid} />
          <Cutout image={rail.side} hanger={hanger} />
        </span>
      ) : null}
      <span ref={(n) => register(index, { turn: n })} className="absolute inset-0 [transform-style:preserve-3d]" style={{ transform: `perspective(${PERSPECTIVE}px) rotateY(${REST}deg)` }}>
        {(["front", "back"] as const).map((face) => (
          <span key={face} data-face={face} className={cn("absolute inset-0 [backface-visibility:hidden]", face === "back" && "[transform:rotateY(180deg)]")}>
            <Hardware uid={uid} />
            {front ? <Cutout image={face === "back" && back ? back : front} hanger={hanger} /> : <Framed image={item.image} />}
          </span>
        ))}
      </span>
      <span ref={(n) => register(index, { tag: n })} aria-hidden className="pointer-events-none absolute top-[10.3%] left-1/2 origin-top -rotate-12">
        <HangTag text={tag} />
      </span>
    </span>
  );
});
