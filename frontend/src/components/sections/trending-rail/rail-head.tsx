import { HeadingRise } from "@/components/shared/heading-rise";
import { cn } from "@/lib/utils";

/** A rail's dress: the new store passes its own heading row and current-piece mark; the scenes and physics stay one. */
export type RailDress = {
  /** The row holding the small line and the heading. */
  head: string;
  /** The small line over the heading. */
  eyebrow: string;
  /** The heading. */
  heading: string;
  /** The dot under the rail for the piece in the middle. */
  dot: string;
  /** The pieces slide in along the rod from the right the first time the rail comes into view (the new store). */
  slideIn?: boolean;
};
export const TODAY_RAIL: RailDress = {
  head: "container-page mb-6 flex flex-col items-center gap-3 text-center md:mb-8",
  eyebrow: "tracking-label text-[0.7rem] uppercase text-muted-foreground",
  heading: "font-luxe text-[clamp(1.75rem,3.6vw,3rem)] leading-tight font-light text-balance text-ink",
  dot: "bg-foreground",
};

/** The small line and heading over either rail. */
export function RailHead({ id, eyebrow, heading, dress }: { id: string; eyebrow: string; heading: string; dress: RailDress }) {
  return (
    <div className={dress.head}>
      {eyebrow ? <p className={dress.eyebrow}>{eyebrow}</p> : null}
      <HeadingRise as="h2" id={id} text={heading} className={dress.heading} />
    </div>
  );
}

/** The dot for one piece under a rail: long and marked for the piece in the middle. */
export function railDot(on: boolean, dress: RailDress) {
  return cn("h-1.5 rounded-full transition-[width,background-color] duration-(--duration-base)", on ? cn("w-6", dress.dot) : "w-1.5 bg-foreground/25");
}
