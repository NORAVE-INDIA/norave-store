"use client";

import { Check, X } from "lucide-react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { type CollectionQuery, filterCount, type Sort, SORT_OPTIONS, toggle } from "@/lib/api/collection-query";
import { cn } from "@/lib/utils";

/** Every size and colour in the collection, as the store API lists them. */
export type Facets = { sizes: string[]; colours: string[] };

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
  sheetButton: "tracking-label flex min-h-12 w-full items-center justify-center bg-foreground text-xs uppercase text-background transition-[scale,opacity] duration-(--duration-fast) active:scale-[0.98]",
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The filters, the same in the desktop column and the phone sheet. Each tap changes the page address at once. */
export function FilterPanel({ facets, query, onChange, onClear, showInStock = true, dress = TODAY_PANEL, sort, picked = filterCount(query) }: PanelProps) {
  return (
    <div className="flex flex-col gap-9">
      {sort ? <SortChips dress={dress} value={sort.value} onChange={sort.onChange} /> : null}
      {facets.sizes.length > 0 ? (
        <Chips dress={dress} legend="Size" values={facets.sizes} picked={query.sizes} onToggle={(v) => onChange({ ...query, sizes: toggle(query.sizes, v) })} />
      ) : null}
      {facets.colours.length > 0 ? (
        <Chips dress={dress} legend="Colour" values={facets.colours} picked={query.colours} onToggle={(v) => onChange({ ...query, colours: toggle(query.colours, v) })} />
      ) : null}
      {showInStock ? <InStock box={dress.box} on={query.available} onToggle={() => onChange({ ...query, available: !query.available })} /> : null}
      {picked > 0 ? (
        <button
          type="button"
          onClick={onClear}
          className={cn(
            "tracking-label inline-flex min-h-11 items-center self-start text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground",
            FOCUS,
          )}
        >
          Clear all
        </button>
      ) : null}
    </div>
  );
}

/** The order as one pick of chips, for the sheet that holds the sort too. */
function SortChips({ dress, value, onChange }: { dress: PanelDress; value: Sort; onChange: (sort: Sort) => void }) {
  return (
    <div role="radiogroup" aria-labelledby="sort-chips-legend">
      <p id="sort-chips-legend" className={dress.legend}>
        Sort by
      </p>
      <div className="flex flex-wrap gap-2">
        {SORT_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={cn(dress.chip, "transition-[color,background-color,border-color,scale] duration-(--duration-fast) active:scale-[0.97] motion-reduce:transition-none", FOCUS, o.value === value ? dress.chipOn : dress.chipOff)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

type ChipsProps = { dress: PanelDress; legend: string; values: string[]; picked: string[]; onToggle: (value: string) => void };

function Chips({ dress, legend, values, picked, onToggle }: ChipsProps) {
  return (
    <fieldset>
      <legend className={dress.legend}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {values.map((value) => {
          const on = picked.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(value)}
              className={cn(
                dress.chip,
                "transition-[color,background-color,border-color,scale] duration-(--duration-fast) active:scale-[0.97] motion-reduce:transition-none",
                FOCUS,
                on ? dress.chipOn : dress.chipOff,
              )}
            >
              {value}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function InStock({ box, on, onToggle }: { box: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className={cn("group inline-flex min-h-11 items-center gap-3 self-start text-sm text-foreground", FOCUS)}>
      <span
        aria-hidden
        className={cn(
          box,
          "inline-flex items-center justify-center transition-colors duration-(--duration-fast)",
          on ? "border-foreground bg-foreground text-background" : "border-border-strong group-hover:border-foreground",
        )}
      >
        {on ? <Check className="size-3.5" strokeWidth={2} /> : null}
      </span>
      In stock only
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-y border-border px-5 py-6">
          <FilterPanel {...panel} />
        </div>
        <div className="shrink-0 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetClose className={dress.sheetButton}>
            {pending ? "Updating" : `Show ${total} ${total === 1 ? "piece" : "pieces"}`}
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
