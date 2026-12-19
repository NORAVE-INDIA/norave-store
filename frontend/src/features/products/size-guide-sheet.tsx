"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useId, useState } from "react";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { track } from "@/lib/analytics/track";
import type { Product } from "@/lib/api/products";
import { duration, ease } from "@/lib/motion";
import { useWide } from "@/lib/use-wide";
import { cn } from "@/lib/utils";

import { SizeFigure } from "./size-figure";
import { figurePoints } from "./size-figures";
import { type Chart, findFit, readCell, type Fit, inputMeasure, pairedUnits, readTyped, shownColumns, type Unit } from "./size-chart";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ButtonIcon } from "@/components/shared/button-icon";

const QUIET_LINK =
  "tracking-label inline-flex min-h-11 items-center gap-1.5 self-start text-[0.7rem] uppercase text-muted-foreground underline underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground";
const LABEL = "tracking-label text-[0.7rem] uppercase text-muted-foreground";
const SQUARE =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 border px-4 text-sm transition-colors duration-(--duration-base) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type Props = {
  product: Pick<Product, "slug" | "name" | "fit_note" | "size_chart">;
  /** What buyers say about the fit (U5), under the fit note; "" for nothing. */
  buyersFit?: string;
  /** A page called size-guide is published: the sheet ends with a link to it. */
  guidePage: boolean;
  /** The size picked on the page, marked in the chart. */
  chosen?: string | null;
  /** Sizes that can be picked now; a row of one of them picks it and closes the sheet. */
  pickable?: readonly string[];
  onPick?: (size: string) => void;
  /** The signed in shopper's own size for this kind (Phase 4, step 4b), and how to keep a new one. */
  yourSize?: string;
  onKeep?: (size: string) => void;
  keeping?: boolean;
  keepError?: string;
};

/**
 * Size guide (Phase 4, step 4a): the product's size chart in a sheet, from the right on a computer and up from the
 * bottom on a phone. A shopper types a measurement and the fitting size is marked (between two sizes, the larger),
 * switches between cm and inches when the chart has both, and picks a size from the chart itself. It closes with Esc,
 * the close button or a tap outside.
 */
export function SizeGuideSheet({ product, buyersFit = "", guidePage, chosen = null, pickable = [], onPick, yourSize = "", onKeep, keeping = false, keepError = "" }: Props) {
  const [open, setOpen] = useState(false);
  const wide = useWide();
  if (!product.size_chart) return null;
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
    >
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          track("size_guide_open", { slug: product.slug });
        }}
        className={QUIET_LINK}
      >
        <ButtonIcon label="Size guide" />
        Size guide
      </button>
      <SheetContent side={wide ? "right" : "bottom"} className={cn("gap-0 p-0", wide ? "w-full sm:max-w-lg" : "max-h-[88dvh]")}>
        <div className="border-b border-border px-6 pt-6 pb-5 pr-14">
          <SheetTitle className="font-luxe text-3xl font-light text-ink">Size guide</SheetTitle>
          <SheetDescription className="mt-1 text-sm text-muted-foreground">{product.name}</SheetDescription>
        </div>
        <GuideBody
          chart={product.size_chart}
          fitNote={product.fit_note}
          buyersFit={buyersFit}
          guidePage={guidePage}
          chosen={chosen}
          pickable={pickable}
          onPick={
            onPick
              ? (size) => {
                  onPick(size);
                  setOpen(false);
                }
              : undefined
          }
          onLeave={() => setOpen(false)}
          yourSize={yourSize}
          onKeep={onKeep}
          keeping={keeping}
          keepError={keepError}
        />
      </SheetContent>
    </Sheet>
  );
}

type BodyProps = {
  chart: Chart & { note: string; kind: string };
  fitNote: string;
  buyersFit: string;
  guidePage: boolean;
  chosen: string | null;
  pickable: readonly string[];
  onPick?: (size: string) => void;
  onLeave: () => void;
  yourSize: string;
  onKeep?: (size: string) => void;
  keeping: boolean;
  keepError: string;
};

function GuideBody({ chart, fitNote, buyersFit, guidePage, chosen, pickable, onPick, onLeave, yourSize, onKeep, keeping, keepError }: BodyProps) {
  const units = pairedUnits(chart);
  const [unit, setUnit] = useState<Unit | null>(units[0] ?? null);
  const [typed, setTyped] = useState("");
  const measure = inputMeasure(chart, unit);
  const value = readTyped(typed);
  const fit = measure && value !== null ? findFit(chart, measure, value) : null;
  const columns = shownColumns(chart, unit);
  // The measuring figure and the table point at each other: a dot lights its column, a column its dot.
  const points = figurePoints(chart.kind, chart.columns);
  const [active, setActive] = useState<string | null>(null);
  const lit = new Set(points.find((p) => p.key === active)?.columns ?? []);
  const pointOf = (ci: number) => points.find((p) => p.columns.includes(ci))?.key ?? null;
  const fitSize = fit ? chart.rows[fit.row][0] : null;
  const canPick = (s: string | null) => !!s && !!onPick && pickable.includes(s);
  // A typed measurement follows the switch: 57 cm becomes 22.4 in, never 57 in.
  const switchUnit = (next: Unit) => {
    if (value !== null && unit && next !== unit) setTyped(String(Math.round((next === "in" ? value / 2.54 : value * 2.54) * 10) / 10));
    setUnit(next);
  };
  return (
    <ScrollArea className="flex-1">
      <div className="flex flex-col gap-7 px-6 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {fitNote || buyersFit ? (
          <div className="flex flex-col gap-1.5 text-base text-foreground">
            <span className={LABEL}>Fit</span>
            {fitNote ? <p>{fitNote}</p> : null}
            {buyersFit ? <p className="text-sm text-muted-foreground">{buyersFit}</p> : null}
          </div>
        ) : null}

        {points.length ? (
          <div className="flex flex-col gap-3">
            <span className={LABEL}>How to measure</span>
            <SizeFigure kind={chart.kind} points={points} active={active} onActive={setActive} />
          </div>
        ) : null}

        {measure ? (
          <FindSize
            measure={measure.name}
            unit={measure.unit}
            example={exampleOf(chart, measure.index)}
            typed={typed}
            onType={setTyped}
            fit={fit}
            size={fitSize}
            chosen={chosen}
            canPick={canPick(fitSize)}
            onPick={onPick}
            yourSize={yourSize}
            onKeep={onKeep}
            keeping={keeping}
            keepError={keepError}
          />
        ) : null}

        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between gap-4">
            <span className={LABEL}>The chart</span>
            {units.length ? <UnitSwitch value={unit ?? "cm"} onChange={switchUnit} /> : null}
          </div>
          <div className="relative overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-foreground">
                  {columns.map((ci) => (
                    <th
                      key={ci}
                      scope="col"
                      onPointerEnter={(e) => e.pointerType === "mouse" && pointOf(ci) && setActive(pointOf(ci))}
                      onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
                      className={cn(
                        LABEL,
                        "py-3 pr-5 text-left font-normal whitespace-nowrap transition-colors duration-(--duration-base)",
                        ci === 0 && "sticky left-0 z-10 bg-popover",
                        lit.has(ci) && "text-foreground",
                      )}
                    >
                      {chart.columns[ci]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.rows.map((r, ri) => (
                  <ChartRow
                    key={ri}
                    cells={columns.map((ci) => r[ci] ?? "")}
                    lit={columns.map((ci) => lit.has(ci))}
                    fits={fit?.row === ri}
                    chosen={r[0] === chosen}
                    yours={yourSize !== "" && r[0] === yourSize}
                    pick={canPick(r[0]) ? () => onPick?.(r[0]) : undefined}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {chart.note ? <p className="text-sm text-muted-foreground">{chart.note}</p> : null}
        </div>

        {guidePage ? (
          <Link href="/pages/size-guide" onClick={onLeave} className={QUIET_LINK}>
            The full size guide
          </Link>
        ) : null}
      </div>
    </ScrollArea>
  );
}

type FindProps = {
  measure: string;
  unit: Unit;
  typed: string;
  onType: (s: string) => void;
  fit: Fit | null;
  size: string | null;
  chosen: string | null;
  canPick: boolean;
  onPick?: (size: string) => void;
  yourSize: string;
  onKeep?: (size: string) => void;
  keeping: boolean;
  keepError: string;
  example: string;
};

/** A typical number for the box's example: the middle row's measurement, never one made up. */
function exampleOf(chart: Chart, col: number): string {
  const b = readCell(chart.rows[Math.floor(chart.rows.length / 2)]?.[col] ?? "");
  return b ? String(Math.round(b[0] * 10) / 10) : "";
}

/** Type a measurement; the size that fits is named and marked in the chart. */
function FindSize({ measure, unit, typed, onType, fit, size, chosen, canPick, onPick, yourSize, onKeep, keeping, keepError, example }: FindProps) {
  const id = useId();
  const reduce = useReducedMotion();
  const word = unit === "cm" ? "cm" : "inches";
  return (
    <div className="flex flex-col gap-3 border-y border-border py-5">
      <label htmlFor={id} className={LABEL}>
        Find your size
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex h-11 items-center border border-border-strong focus-within:border-foreground">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={typed}
            placeholder={example || (unit === "cm" ? "57" : "22.5")}
            onChange={(e) => onType(e.target.value)}
            aria-describedby={`${id}-said`}
            className="h-full w-20 bg-transparent px-3 text-base tabular-nums text-foreground outline-none placeholder:text-muted-foreground"
          />
          <span className="pr-3 text-sm text-muted-foreground">{unit}</span>
        </div>
        <span className="text-sm text-muted-foreground">{`Your ${measure.toLowerCase()} in ${word}`}</span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {fit && size ? (
          <motion.div
            key={size}
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: duration.fast, ease }}
            className="flex flex-wrap items-center gap-x-4 gap-y-2"
          >
            <p id={`${id}-said`} aria-live="polite" className="text-base text-foreground">
              {fitWords(fit, size)}
            </p>
            {canPick && size !== chosen ? (
              <button type="button" onClick={() => onPick?.(size)} className={cn(SQUARE, "border-foreground bg-foreground text-background hover:opacity-90")}>
                <ButtonIcon label="Choose" />
                {`Choose ${size}`}
              </button>
            ) : size === chosen ? (
              <span className={LABEL}>Chosen</span>
            ) : null}
            {size === yourSize ? (
              <span className={LABEL}>Your size</span>
            ) : onKeep ? (
              <button type="button" disabled={keeping} onClick={() => onKeep(size)} className={QUIET_LINK}>
                <ButtonIcon label={keeping ? "Keeping" : "Keep as my size"} />
                {keeping ? "Keeping" : "Keep as my size"}
              </button>
            ) : null}
            {keepError ? (
              <p role="alert" className="w-full text-sm text-foreground">
                {keepError}
              </p>
            ) : null}
          </motion.div>
        ) : (
          <p key="hint" id={`${id}-said`} aria-live="polite" className="text-sm text-muted-foreground">
            {typed && readTyped(typed) === null ? `Type the number only, like ${example || "57"}.` : "Measure with a soft tape, then type the number."}
          </p>
        )}
      </AnimatePresence>
    </div>
  );
}

function fitWords(fit: Fit, size: string): string {
  if (fit.beyond === "small") return `Below the chart, so ${size}, the smallest.`;
  if (fit.beyond === "large") return `Above the chart, so ${size}, the largest.`;
  if (fit.between) return `Between two sizes, so ${size}, the larger.`;
  return `Size ${size} fits.`;
}

/** cm or inches, when the chart gives both. */
function UnitSwitch({ value, onChange }: { value: Unit; onChange: (u: Unit) => void }) {
  return (
    <div role="radiogroup" aria-label="Measurements in" className="flex">
      {(["cm", "in"] as const).map((u) => (
        <button
          key={u}
          type="button"
          role="radio"
          aria-checked={value === u}
          onClick={() => onChange(u)}
          className={cn(SQUARE, "-ml-px first:ml-0", value === u ? "relative border-foreground bg-foreground text-background" : "border-border-strong text-foreground hover:border-foreground")}
        >
          {u}
        </button>
      ))}
    </div>
  );
}

type RowProps = { cells: string[]; lit: boolean[]; fits: boolean; chosen: boolean; yours: boolean; pick?: () => void };

/** One size. The fitting size carries the house diamond; the size picked on the page is shaded; a size that can be picked picks on a tap. */
function ChartRow({ cells, lit, fits, chosen, yours, pick }: RowProps) {
  const shade = (i: number) => (fits ? "bg-muted" : lit[i] ? "bg-muted/70" : chosen ? "bg-muted/50" : "bg-popover");
  return (
    <tr className="border-b border-border last:border-b-0">
      {cells.map((cell, i) => (
        <td
          key={i}
          className={cn("py-3 pr-5 whitespace-nowrap tabular-nums text-foreground transition-colors duration-(--duration-base)", shade(i), i === 0 && "sticky left-0 z-10")}
        >
          {i === 0 ? <SizeCell size={cell} fits={fits} chosen={chosen} yours={yours} pick={pick} /> : cell}
        </td>
      ))}
    </tr>
  );
}

function SizeCell({ size, fits, chosen, yours, pick }: { size: string; fits: boolean; chosen: boolean; yours: boolean; pick?: () => void }) {
  const mark = <span aria-hidden className={cn("ml-1 inline-block size-1.5 shrink-0 rotate-45", fits ? "bg-ink" : "bg-transparent")} />;
  const label = [size, chosen && "chosen", fits && "fits you", yours && "your size"].filter(Boolean).join(", ");
  if (!pick) {
    return (
      <span className="inline-flex items-center gap-3 font-medium" aria-label={label}>
        {mark}
        {size}
        {yours ? <span className={cn(LABEL, "text-[0.6rem]")}>Yours</span> : null}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={pick}
      aria-label={`Choose size ${label}`}
      className="-my-3 inline-flex min-h-11 items-center gap-3 font-medium underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {mark}
      {size}
      {yours ? <span className={cn(LABEL, "text-[0.6rem]")}>Yours</span> : null}
    </button>
  );
}
