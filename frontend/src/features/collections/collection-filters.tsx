"use client";

import { Check, X } from "lucide-react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { type CollectionQuery, hasFilters, toggle } from "@/lib/api/collection-query";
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
};

const LEGEND = "tracking-label mb-4 text-[0.7rem] uppercase text-muted-foreground";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The filters, the same in the desktop column and the phone sheet. Each tap changes the page address at once. */
export function FilterPanel({ facets, query, onChange, onClear, showInStock = true }: PanelProps) {
  return (
    <div className="flex flex-col gap-9">
      {facets.sizes.length > 0 ? (
        <Chips legend="Size" values={facets.sizes} picked={query.sizes} onToggle={(v) => onChange({ ...query, sizes: toggle(query.sizes, v) })} />
      ) : null}
      {facets.colours.length > 0 ? (
        <Chips legend="Colour" values={facets.colours} picked={query.colours} onToggle={(v) => onChange({ ...query, colours: toggle(query.colours, v) })} />
      ) : null}
      {showInStock ? <InStock on={query.available} onToggle={() => onChange({ ...query, available: !query.available })} /> : null}
      {hasFilters(query) ? (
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

function Chips({ legend, values, picked, onToggle }: { legend: string; values: string[]; picked: string[]; onToggle: (value: string) => void }) {
  return (
    <fieldset>
      <legend className={LEGEND}>{legend}</legend>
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
                "min-h-11 min-w-11 border px-3.5 text-sm transition-[color,background-color,border-color,scale] duration-(--duration-fast) active:scale-[0.97] motion-reduce:transition-none",
                FOCUS,
                on ? "border-foreground bg-foreground text-background" : "border-border-strong text-foreground [@media(hover:hover)]:hover:border-foreground",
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

function InStock({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className={cn("group inline-flex min-h-11 items-center gap-3 self-start text-sm text-foreground", FOCUS)}>
      <span
        aria-hidden
        className={cn(
          "inline-flex size-5 items-center justify-center border transition-colors duration-(--duration-fast)",
          on ? "border-foreground bg-foreground text-background" : "border-border-strong group-hover:border-foreground",
        )}
      >
        {on ? <Check className="size-3.5" strokeWidth={2} /> : null}
      </span>
      In stock only
    </button>
  );
}

type SheetProps = PanelProps & { open: boolean; onOpenChange: (open: boolean) => void; total: number; pending: boolean };

/** Phones and tablets: the filters in a sheet from the bottom, with the count on the button that closes it. */
export function FilterSheet({ open, onOpenChange, total, pending, ...panel }: SheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[85dvh] gap-0 border-border p-0">
        <div className="flex h-14 shrink-0 items-center justify-between px-5">
          <SheetTitle className="tracking-label text-[0.7rem] uppercase text-foreground">Filter</SheetTitle>
          <SheetClose aria-label="Close filters" className="-mr-3 inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X aria-hidden className="size-5" strokeWidth={1.5} />
          </SheetClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-y border-border px-5 py-6">
          <FilterPanel {...panel} />
        </div>
        <div className="shrink-0 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetClose className="tracking-label flex min-h-12 w-full items-center justify-center bg-foreground text-xs uppercase text-background transition-[scale,opacity] duration-(--duration-fast) active:scale-[0.98]">
            {pending ? "Updating" : `Show ${total} ${total === 1 ? "piece" : "pieces"}`}
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
