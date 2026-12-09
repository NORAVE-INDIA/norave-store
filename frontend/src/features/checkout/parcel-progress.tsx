import { NOTE, PART_LABEL } from "@/components/shared/solid-button";
import { type OrderPage, PARCEL_STEPS, parcelStepLabel } from "@/lib/api/checkout";
import { formatInstant, formatInstantDay } from "@/lib/format/date";
import { cn } from "@/lib/utils";

type Parcel = NonNullable<OrderPage["parcel"]>;

/**
 * Where the parcel is, on NORAVÉ's own page (TRACKING-PAGE-PLAN.md): four steps marked by a short rule in ink once
 * reached, the day it is expected, and each step with its town and time, the newest first. The courier is never
 * named and its site never linked; a delay says plainly that we are looking into it.
 */
export function ParcelProgress({ parcel, delivered }: { parcel: Parcel; delivered: boolean }) {
  const step = delivered ? "delivered" : parcel.step;
  // A delay keeps the steps already reached: the bars show the newest real step, the note says what happened.
  const shown = step === "attention" ? (parcel.events.find((e) => PARCEL_STEPS.some((s) => s.key === e.step))?.step ?? "") : step;
  const reached = PARCEL_STEPS.findIndex((s) => s.key === shown);
  // The courier's own delivered scan ends the wait too, before Mission Control's job marks the order delivered.
  const expected = parcel.expected_by && step !== "delivered" && step !== "attention" ? formatInstantDay(parcel.expected_by) : "";
  return (
    <section aria-label="Where your parcel is" className="flex flex-col gap-6 border-t border-border pt-6">
      <p className={PART_LABEL}>Where it is</p>
      <ol className="grid grid-cols-2 gap-x-4 gap-y-5 md:grid-cols-4">
        {PARCEL_STEPS.map((s, i) => {
          const done = reached >= i;
          return (
            <li key={s.key} aria-current={i === reached ? "step" : undefined} className="flex flex-col gap-2">
              <span aria-hidden className={cn("h-px w-full v2:h-1 v2:rounded-full", done ? "bg-foreground" : "bg-border")} />
              <span className={cn("text-sm", i === reached ? "text-foreground" : done ? "text-foreground/80" : "text-muted-foreground")}>
                {s.label}
                {done ? <span className="sr-only">, done</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {step === "attention" ? (
        <p className={`${NOTE} text-sm text-pretty text-foreground`}>
          Your parcel has met a delay. We are looking into it with the courier and will write to you.
        </p>
      ) : null}
      {expected ? <p className="text-sm text-foreground">Expected by {expected}</p> : null}
      {parcel.events.length > 0 ? (
        <ol aria-label="Your parcel's journey" className="flex flex-col divide-y divide-border border-t border-border">
          {parcel.events.slice(0, 8).map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
              <span className="text-sm text-foreground">{[parcelStepLabel(e.step), e.city].filter(Boolean).join(", ")}</span>
              <time dateTime={e.at} className="text-xs text-muted-foreground tabular-nums">
                {formatInstant(e.at)}
              </time>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
