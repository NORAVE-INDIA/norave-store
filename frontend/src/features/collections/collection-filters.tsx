"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { animate, AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useId, useLayoutEffect, useRef, useState } from "react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { type CollectionQuery, filterCount, type Sort, SORT_OPTIONS, toggle } from "@/lib/api/collection-query";
import type { CollectionPage } from "@/lib/api/collections";
import type { SellState } from "@/lib/api/products";
import { RISE } from "@/features/products/product-card";
import { duration, ease, springPop } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { PriceRange } from "./price-range";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ButtonIcon } from "@/components/shared/button-icon";
import { ChoiceMark } from "@/components/shared/choice-mark";

/** What the whole list holds (sizes, colours, price span, sell states, discount steps), as the store API lists it. */
export type Facets = Pick<CollectionPage, "sizes" | "colours" | "price_min_paise" | "price_max_paise" | "states" | "discounts">;

type PanelProps = {
  facets: Facets;
  query: CollectionQuery;
  onChange: (next: CollectionQuery) => void;
  onClear: () => void;
  /** False on a collection with nothing to buy yet: "In stock only" would hide every piece, so it is not offered. */
  showInStock?: boolean;
  dress?: PanelDress;
  /** The order as chips at the top, in the new store's phone sheet ("Filter and sort"). */
  sort?: { value: Sort; onChange: (sort: Sort) => void };
  /** How many choices Clear all would undo; the query's filters unless the page counts more (Offers on today's store). */
  picked?: number;
};

/** The filters' dress: the new store passes its own chips, box and sheet; what each tap does stays one. */
export type PanelDress = {
  /** The small heading over each group. */
  legend: string;
  /** Each size or colour chip, then its look when picked and when not. */
  chip: string;
  chipOn: string;
  chipOff: string;
  /** The tick box of "In stock only". */
  box: string;
  /** The phone sheet's name and the button that opens it, and whether the sort moves into it from the row. */
  sheetName: string;
  sortInSheet: boolean;
  /** Added to the phone sheet (its corners), its title, its close button (added) and its closing button. */
  sheet: string;
  title: string;
  close: string;
  sheetButton: string;
};
export const TODAY_PANEL: PanelDress = {
  legend: "tracking-label mb-4 text-[0.7rem] uppercase text-muted-foreground",
  chip: "min-h-11 min-w-11 border px-3.5 text-sm",
  chipOn: "border-foreground bg-foreground text-background",
  chipOff: "border-border-strong text-foreground [@media(hover:hover)]:hover:border-foreground",
  box: "size-5 border",
  sheetName: "Filter",
  sortInSheet: false,
  sheet: "",
  title: "tracking-label text-[0.7rem] uppercase text-foreground",
  close: "",
  sheetButton: "tracking-label flex min-h-12 w-full items-center justify-center gap-2 bg-foreground text-xs uppercase text-background transition-[scale,opacity] duration-(--duration-fast) active:scale-[0.98]",
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The words for each sell state in the Availability section. */
const STATE_WORDS: Record<SellState, string> = { ready: "Ready to ship", preorder: "Pre-order", notify: "Coming soon" };
/** Sizes shown before "Show all", so a long list of sizes never fills the column. */
const SIZES_SHOWN = 8;

/**
 * The filters, the same in the desktop column and the phone sheet: each kind in its own section that folds open, closed
 * until the shopper opens it or has a pick in it. Each tap changes the page address at once; the price slider when let go.
 */
export function FilterPanel({ facets, query, onChange, onClear, showInStock = true, dress = TODAY_PANEL, sort, picked = filterCount(query) }: PanelProps) {
  const states = facets.states.length > 1 ? facets.states : [];
  const pickedStates = query.states.length + (query.available ? 1 : 0);
  const priced = query.minPrice !== null || query.maxPrice !== null;
  return (
    <LazyMotion features={domAnimation}>
      <div className="flex flex-col">
        {sort ? <SortRows dress={dress} value={sort.value} onChange={sort.onChange} /> : null}
        {facets.price_max_paise > facets.price_min_paise ? (
          <Section dress={dress} title="Price" picked={priced ? 1 : 0}>
            <PriceRange
              key={`${query.minPrice}-${query.maxPrice}`}
              minPaise={facets.price_min_paise}
              maxPaise={facets.price_max_paise}
              minPrice={query.minPrice}
              maxPrice={query.maxPrice}
              onCommit={(minPrice, maxPrice) => onChange({ ...query, minPrice, maxPrice })}
            />
          </Section>
        ) : null}
        {states.length > 0 || showInStock ? (
          <Section dress={dress} title="Availability" picked={pickedStates}>
            <div className="flex flex-col">
              {states.map((st) => (
                <Tick key={st} box={dress.box} on={query.states.includes(st)} onToggle={() => onChange({ ...query, states: toggle(query.states, st) as SellState[] })}>
                  {STATE_WORDS[st]}
                </Tick>
              ))}
              {showInStock ? (
                <Tick box={dress.box} on={query.available} onToggle={() => onChange({ ...query, available: !query.available })}>
                  In stock only
                </Tick>
              ) : null}
            </div>
          </Section>
        ) : null}
        {facets.discounts.length > 0 ? (
          <Section dress={dress} title="Discount" picked={query.discount > 0 || query.offers ? 1 : 0}>
            {/* One choice at most, and tapping it again lets it go, so nothing reads as picked while every piece shows. */}
            <div role="group" aria-label="Discount" className="flex flex-col">
              <Tick box={cn(dress.box, "rounded-full")} kind="toggle" on={query.offers && query.discount === 0} onToggle={() => onChange({ ...query, offers: !(query.offers && query.discount === 0), discount: 0 })}>
                Any deal
              </Tick>
              {facets.discounts.map((d) => (
                <Tick key={d} box={cn(dress.box, "rounded-full")} kind="toggle" on={query.discount === d} onToggle={() => onChange({ ...query, discount: query.discount === d ? 0 : d })}>
                  {d}% off or more
                </Tick>
              ))}
            </div>
          </Section>
        ) : null}
        {facets.sizes.length > 0 ? (
          <Section dress={dress} title="Size" picked={query.sizes.length}>
            <Chips dress={dress} legend="Size" values={facets.sizes} picked={query.sizes} onToggle={(v) => onChange({ ...query, sizes: toggle(query.sizes, v) })} />
          </Section>
        ) : null}
        {facets.colours.length > 0 ? (
          <Section dress={dress} title="Colour" picked={query.colours.length}>
            <Chips dress={dress} legend="Colour" values={facets.colours} picked={query.colours} onToggle={(v) => onChange({ ...query, colours: toggle(query.colours, v) })} />
          </Section>
        ) : null}
        <AnimatePresence initial={false}>
          {picked > 0 ? (
            <m.button
              key="clear"
              type="button"
              onClick={onClear}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: duration.fast, ease }}
              className={cn(
                "tracking-label mt-5 inline-flex min-h-11 items-center gap-1.5 self-start text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground",
                FOCUS,
              )}
            >
              <X aria-hidden strokeWidth={1.5} className="size-4" />
              Clear all
            </m.button>
          ) : null}
        </AnimatePresence>
      </div>
    </LazyMotion>
  );
}

type SectionProps = { dress: PanelDress; title: string; picked: number; children: React.ReactNode };

/** One kind of filter under a hairline: its name and how many are on, and the choices folding open below. */
function Section({ dress, title, picked, children }: SectionProps) {
  // Open from the start only when the shopper already has a pick in it (a shared link, or after a Back).
  const [open, setOpen] = useState(picked > 0);
  const still = useReducedMotion() ?? false;
  const id = useId();
  return (
    <section className="border-b border-border">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={picked > 0 ? `${title}, ${picked} on` : undefined}
          onClick={() => setOpen((o) => !o)}
          className={cn("flex min-h-13 w-full items-center justify-between gap-3 py-3 text-left", FOCUS)}
        >
          <span className={cn(dress.legend, "mb-0")}>
            {title}
            {picked > 0 ? (
              <m.span key={picked} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: duration.fast, ease }} className="inline-block text-foreground tabular-nums">
                &nbsp;({picked})
              </m.span>
            ) : null}
          </span>
          <ChevronDown aria-hidden strokeWidth={1.5} className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-base) motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open ? (
          <m.div
            key="choices"
            id={id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: still ? 0 : duration.menu, ease }}
            className="overflow-hidden"
          >
            {/* Room on every side for the focus rings, which the fold would otherwise cut. */}
            <div className="px-1 pt-1 pb-5">{children}</div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

/** The order as one pick of rows, like the filters below it, for the sheet that holds the sort too. */
function SortRows({ dress, value, onChange }: { dress: PanelDress; value: Sort; onChange: (sort: Sort) => void }) {
  return (
    <div role="radiogroup" aria-labelledby="sort-rows-legend" className="border-b border-border px-1 pb-4">
      <p id="sort-rows-legend" className={cn(dress.legend, "-mx-1 mb-1")}>
        Sort by
      </p>
      <div className="flex flex-col">
        {SORT_OPTIONS.map((o) => (
          <Tick key={o.value} box={cn(dress.box, "rounded-full")} kind="radio" on={o.value === value} onToggle={() => onChange(o.value)}>
            {o.label}
          </Tick>
        ))}
      </div>
    </div>
  );
}

type ChipsProps = { dress: PanelDress; legend: string; values: string[]; picked: string[]; onToggle: (value: string) => void };

/** The chips of one kind; past eight, the rest wait behind "Show all", unless one of them is picked. */
function Chips({ dress, legend, values, picked, onToggle }: ChipsProps) {
  const [all, setAll] = useState(() => values.slice(SIZES_SHOWN).some((v) => picked.includes(v)));
  const shown = all ? values : values.slice(0, SIZES_SHOWN);
  const box = useRef<HTMLDivElement>(null);
  const from = useRef(0);
  const still = useReducedMotion() ?? false;
  useLayoutEffect(() => {
    const el = box.current;
    const was = from.current;
    from.current = 0;
    if (!el || !was || still) return;
    const to = el.offsetHeight;
    // Held at the old height before the first paint, so it never flashes at the new one.
    el.style.overflow = "hidden";
    el.style.height = `${was}px`;
    animate(el, { height: [was, to] }, { duration: duration.base, ease }).then(() => {
      el.style.height = "";
      el.style.overflow = "";
    });
  }, [all, still]);
  const flip = () => {
    from.current = box.current?.offsetHeight ?? 0;
    setAll((a) => !a);
  };
  return (
    <div className="flex flex-col items-start gap-3">
      {/* Room around the chips for their focus rings while the box is held to its height. */}
      <div ref={box} role="group" aria-label={legend} className="-m-1 flex flex-wrap gap-2 p-1">
        {shown.map((value, i) => {
          const on = picked.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(value)}
              className={cn(
                dress.chip,
                "inline-flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,scale] duration-(--duration-fast) active:scale-[0.97] motion-reduce:transition-none",
                FOCUS,
                on ? dress.chipOn : dress.chipOff,
                // The chips behind Show all rise in when they appear.
                i >= SIZES_SHOWN && RISE,
              )}
            >
              <ChoiceMark on={on} />
              {value}
            </button>
          );
        })}
      </div>
      {values.length > SIZES_SHOWN ? (
        <button
          type="button"
          aria-expanded={all}
          onClick={flip}
          className={cn("inline-flex min-h-11 items-center gap-1.5 text-sm text-foreground underline underline-offset-4", FOCUS)}
        >
          <ChevronDown aria-hidden strokeWidth={1.5} className={cn("size-4 transition-transform duration-(--duration-base) motion-reduce:transition-none", all && "rotate-180")} />
          {all ? "Show fewer" : `Show all ${values.length}`}
        </button>
      ) : null}
    </div>
  );
}

/** A tick box; a round mark for one choice that a second tap lets go (toggle), or one of a set always picked (radio). */
type TickKind = "check" | "toggle" | "radio";
type TickProps = { box: string; on: boolean; onToggle: () => void; kind?: TickKind; children: React.ReactNode };

const TICK_ROLE: Record<TickKind, object> = { check: { role: "checkbox" }, toggle: {}, radio: { role: "radio" } };

/** One row with its mark and its words. */
function Tick({ box, on, onToggle, kind = "check", children }: TickProps) {
  const round = kind !== "check";
  const still = useReducedMotion() ?? false;
  return (
    <button
      type="button"
      {...TICK_ROLE[kind]}
      {...(kind === "toggle" ? { "aria-pressed": on } : { "aria-checked": on })}
      onClick={onToggle}
      className={cn("group inline-flex min-h-11 items-center gap-3 self-start text-sm text-foreground", FOCUS)}
    >
      <span
        aria-hidden
        className={cn(
          box,
          "inline-flex shrink-0 items-center justify-center transition-colors duration-(--duration-fast)",
          on ? "border-foreground bg-foreground text-background" : "border-border-strong group-hover:border-foreground",
        )}
      >
        <AnimatePresence initial={false}>
          {on ? (
            <m.span
              key="mark"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={still ? { duration: 0 } : springPop}
              className="inline-flex"
            >
              {round ? <span className="size-2 rounded-full bg-background" /> : <Check className="size-3.5" strokeWidth={2} />}
            </m.span>
          ) : null}
        </AnimatePresence>
      </span>
      {children}
    </button>
  );
}

type SheetProps = PanelProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number;
  pending: boolean;
  /** Where focus goes back when the sheet closes: the button that opened it. */
  returnFocus?: React.RefObject<HTMLElement | null>;
};

/** Phones and tablets: the filters in a sheet from the bottom, with the count on the button that closes it. */
export function FilterSheet({ open, onOpenChange, total, pending, returnFocus, ...panel }: SheetProps) {
  const dress = panel.dress ?? TODAY_PANEL;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} finalFocus={returnFocus} className={cn("max-h-[85dvh] gap-0 border-border p-0", dress.sheet)}>
        <div className="flex h-14 shrink-0 items-center justify-between px-5">
          <SheetTitle className={dress.title}>{dress.sheetName}</SheetTitle>
          <SheetClose aria-label="Close filters" className={cn("-mr-3 inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring", dress.close)}>
            <X aria-hidden className="size-5" strokeWidth={1.5} />
          </SheetClose>
        </div>
        <ScrollArea className="flex-1 border-y border-border" viewportClassName="px-5 py-6">
          <FilterPanel {...panel} />
        </ScrollArea>
        <div className="shrink-0 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetClose className={dress.sheetButton}>
            <ButtonIcon label={pending ? "Updating" : "Show"} />
            <LazyMotion features={domAnimation}>
              <m.span key={pending ? "updating" : total} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: duration.fast, ease }} className="inline-block">
                {pending ? "Updating" : `Show ${total} ${total === 1 ? "piece" : "pieces"}`}
              </m.span>
            </LazyMotion>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
