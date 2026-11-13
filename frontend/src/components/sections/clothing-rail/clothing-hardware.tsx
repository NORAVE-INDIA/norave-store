/**
 * What the pieces hang from on the clothing rail, drawn in the house leather: a tan shoulder hanger for clothes,
 * a black strap with a metal ring for hats, belts, boots and wallets, and the brushed metal rail. Colours come
 * from the theme tokens (the house hat's leather), the grain from the scanned leather in public/textures.
 */

import { VB_H, VB_W } from "./clothing-physics";

const BOX = `0 0 ${VB_W} ${VB_H}`;
const HOOK = "M100,36 L100,-0.4 C100,-3.4 102.2,-4.2 103.9,-2.8 C104.9,-2 105.4,-1.2 105.6,-0.2";
const BAR = "M38,57 Q70,38 100,36 Q130,38 162,57";
const BAR_STITCH = "M42,53.5 Q71,35.5 100,33.5 Q129,35.5 158,53.5";

/** The shared pieces every hanger and strap reads: the grain and the metal. Drawn once per rail. */
export function HardwareDefs({ uid }: { uid: string }) {
  return (
    <svg aria-hidden width="0" height="0" className="absolute" focusable="false">
      <defs>
        <pattern id={`${uid}-grain`} width="48" height="48" patternUnits="userSpaceOnUse">
          <image href="/textures/leather/ao.jpg" width="48" height="48" preserveAspectRatio="xMidYMid slice" />
        </pattern>
        <linearGradient id={`${uid}-metal`} gradientUnits="userSpaceOnUse" x1="98" x2="102" y1="0" y2="0">
          <stop offset="0" stopColor="var(--muted-foreground)" />
          <stop offset="0.4" stopColor="var(--background)" />
          <stop offset="1" stopColor="var(--muted-foreground)" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function Hook({ uid }: { uid: string }) {
  return (
    <>
      <path d={HOOK} fill="none" stroke="var(--foreground)" strokeOpacity="0.25" strokeWidth="3.4" strokeLinecap="round" transform="translate(0.9 1.1)" />
      <path d={HOOK} fill="none" stroke={`url(#${uid}-metal)`} strokeWidth="2.6" strokeLinecap="round" />
      <rect x="96" y="27" width="8" height="9" rx="2" fill={`url(#${uid}-metal)`} />
    </>
  );
}

/** A tan leather shoulder hanger with a stitched edge, for clothes. */
export function LeatherHanger({ uid }: { uid: string }) {
  return (
    <svg aria-hidden viewBox={BOX} preserveAspectRatio="xMidYMin meet" className="absolute inset-0 size-full overflow-visible">
      <Hook uid={uid} />
      <path d={BAR} fill="none" stroke="var(--foreground)" strokeOpacity="0.22" strokeWidth="10" strokeLinecap="round" transform="translate(0.6 1.6)" />
      <path d={BAR} fill="none" stroke="var(--hat-band)" strokeWidth="9" strokeLinecap="round" />
      <path d={BAR} fill="none" stroke={`url(#${uid}-grain)`} strokeOpacity="0.45" strokeWidth="9" strokeLinecap="round" style={{ mixBlendMode: "multiply" }} />
      <path d={BAR_STITCH} fill="none" stroke="var(--background)" strokeOpacity="0.55" strokeWidth="0.6" strokeDasharray="2 1.6" strokeLinecap="round" />
    </svg>
  );
}

/** A folded black leather strap with a metal ring, for anything that is not worn on the shoulders. */
export function LeatherStrap({ uid }: { uid: string }) {
  return (
    <svg aria-hidden viewBox={BOX} preserveAspectRatio="xMidYMin meet" className="absolute inset-0 size-full overflow-visible">
      <Hook uid={uid} />
      <path d="M93,34 L107,34 L106,66 C106,70 94,70 94,66 Z" fill="var(--hat-felt)" />
      <path d="M93,34 L107,34 L106,66 C106,70 94,70 94,66 Z" fill={`url(#${uid}-grain)`} opacity="0.5" style={{ mixBlendMode: "multiply" }} />
      <path d="M96,37 L96,64 M104,37 L104,64" stroke="var(--background)" strokeOpacity="0.45" strokeWidth="0.55" strokeDasharray="1.8 1.4" />
      <circle cx="100" cy="72" r="5.4" fill="none" stroke={`url(#${uid}-metal)`} strokeWidth="2" />
    </svg>
  );
}

/** A tan leather hang tag with the price, tied to the hook. Rotated by the view as it sways. */
export function HangTag({ text }: { text: string }) {
  return (
    <span className="block">
      <span className="block h-3.5 w-px translate-x-[3px] bg-foreground/35" />
      <span className="relative block -translate-x-1/2 translate-x-[3px] rounded-[3px] bg-leather px-1.5 pt-2 pb-1 text-[9px] leading-none font-semibold tracking-wide whitespace-nowrap text-background tabular-nums shadow-[0_2px_6px_color-mix(in_oklab,var(--foreground)_18%,transparent)]">
        <span className="absolute top-[3px] left-1/2 size-[3px] -translate-x-1/2 rounded-full bg-background/60" />
        {text}
      </span>
    </span>
  );
}

/** The brushed metal rail the hooks sit on, with a bracket at each end. */
export function MetalRail({ top, radius }: { top: number; radius: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 z-0" style={{ top: top - radius, height: radius * 2 }}>
      <div className="absolute inset-x-0 h-3 rounded-full bg-foreground/10 blur-[5px]" style={{ top: radius * 2 + 1 }} />
      <div className="absolute inset-0 rounded-full bg-linear-to-b from-background via-muted-foreground/70 to-foreground/80 shadow-[0_1px_0_color-mix(in_oklab,var(--foreground)_18%,transparent)]" />
      {[0, 1].map((end) => (
        <div key={end} className={`absolute top-1/2 h-7 w-4 -translate-y-1/2 rounded-[3px] bg-linear-to-r from-muted-foreground/60 via-muted-foreground to-foreground/70 ${end ? "right-1.5" : "left-1.5"}`}>
          <span className="absolute top-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground/35" />
          <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground/35" />
        </div>
      ))}
    </div>
  );
}
