"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarCheck, MapPin } from "lucide-react";
import { type FormEvent, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { FIELD, TEXT_BUTTON } from "@/components/shared/solid-button";
import type { Arrival } from "@/lib/api/delivery-load";
import type { Product } from "@/lib/api/products";
import { formatShortDay } from "@/lib/format/date";
import { cn } from "@/lib/utils";

import { PILL } from "../look";
import { ButtonIcon } from "@/components/shared/button-icon";

/** The pin code last checked and its town, kept on this device only so the next product page shows them again. */
const KEY = "norave.pin";
const PIN = /^[1-9][0-9]{5}$/;
const AGAIN = "We could not check it just now. Please try again.";

type Place = { pin: string; city: string };

// The kept place as the page reads it: its stored words, so another tab's check shows here too.
const listeners = new Set<() => void>();
function subscribe(changed: () => void) {
  listeners.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}
function readKept(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function placeIn(raw: string | null): Place | null {
  try {
    const p = JSON.parse(raw ?? "null") as Place | null;
    return p && typeof p.pin === "string" && PIN.test(p.pin) && typeof p.city === "string" && p.city.length <= 80 ? { pin: p.pin, city: p.city } : null;
  } catch {
    return null;
  }
}

function keepPlace(place: Place) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // A private window or full storage: the pin code is simply not kept.
  }
  listeners.forEach((changed) => changed());
}

/** Where a pin code is, through the store's own route: the place, "unknown" when nobody knows it, null when down. */
async function placeOf(pin: string): Promise<Place | "unknown" | null> {
  const r = await fetch(`/api/pincodes/${pin}`);
  if (r.status === 404) return "unknown";
  if (!r.ok) return null;
  const { city } = (await r.json()) as { city: string };
  return { pin, city };
}

type ArrivalTo = { reaches: boolean; arrive_by?: string };

/** The day for one pin code from Shiprocket's courier (5a4): null when the store cannot say, so the general days stay. */
async function arrivalTo(pin: string): Promise<ArrivalTo | null> {
  const r = await fetch(`/api/delivery/${pin}`);
  if (r.status !== 200) return null;
  const to = (await r.json()) as ArrivalTo;
  return typeof to.reaches === "boolean" ? to : null;
}

/**
 * When the piece arrives, under the purchase on the new product page (Phase 19f3): the days from the store's
 * delivery window, and the shopper's pin code with its town once checked. With a pin code known, the day comes from
 * the courier that reaches it (5a4). Only for a piece ready to ship; a
 * pre-order shows its batch instead, and nothing shows when the store cannot say. While a sold out size is chosen
 * (data-gone in the page's buying column) it folds away, as nothing arrives.
 */
export function DeliveryDates({ product, arrival }: { product: Product; arrival: Arrival | null }) {
  if (!arrival || product.sell_state !== "ready" || product.stock === "sold_out") return null;
  return (
    <div className="grid grid-rows-[1fr] transition-[grid-template-rows,margin,opacity,visibility] duration-(--duration-base) group-has-data-gone/buy:invisible group-has-data-gone/buy:-mt-8 group-has-data-gone/buy:grid-rows-[0fr] group-has-data-gone/buy:opacity-0 motion-reduce:transition-none">
      <div className="min-h-0 group-has-data-gone/buy:overflow-hidden">
        <Dates arrival={arrival} />
      </div>
    </div>
  );
}

function Dates({ arrival }: { arrival: Arrival }) {
  // The server has no storage, so the page first draws without a kept pin code.
  const kept = useSyncExternalStore(subscribe, readKept, () => null);
  const place = useMemo(() => placeIn(kept), [kept]);
  const pin = place?.pin ?? "";
  const { data: to } = useQuery({ queryKey: ["arrival-to", pin], queryFn: () => arrivalTo(pin), enabled: pin !== "", staleTime: 300_000, retry: false });
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const fieldId = useId();
  const problemId = useId();

  const open = () => {
    setTyped(place?.pin ?? "");
    setProblem("");
    setEditing(true);
  };
  const close = () => {
    setEditing(false);
    // Back to the button that opened the field, so a keyboard user is not dropped at the top of the page.
    requestAnimationFrame(() => opener.current?.focus());
  };
  const check = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const pin = typed.trim();
    if (!PIN.test(pin)) {
      setProblem("Please enter the six digits of your pin code.");
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      const p = await placeOf(pin);
      if (p === "unknown") setProblem("We could not find this pin code. Please check it.");
      else if (!p) setProblem(AGAIN);
      else {
        keepPlace(p);
        close();
      }
    } catch {
      setProblem(AGAIN);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1 text-sm">
      <p aria-live="polite" className="flex items-start gap-2.5 text-foreground">
        <CalendarCheck aria-hidden strokeWidth={1.5} className="mt-0.5 size-4 shrink-0 text-highlight" />
        {to?.reaches && to.arrive_by ? (
          <span>
            Arrives by <strong className="font-medium">{formatShortDay(to.arrive_by)}</strong>
          </span>
        ) : to && !to.reaches ? (
          <span>Our team arranges delivery to this pin code personally and will confirm the day with you.</span>
        ) : (
          <span>
            Arrives between <strong className="font-medium">{formatShortDay(arrival.arrive_from)}</strong> and{" "}
            <strong className="font-medium">{formatShortDay(arrival.arrive_by)}</strong>
          </span>
        )}
      </p>
      {editing ? (
        <form onSubmit={check} noValidate onKeyDown={(e) => e.key === "Escape" && close()} className="mt-2 flex flex-col gap-2">
          <div className="flex gap-2">
            <label htmlFor={fieldId} className="sr-only">
              Pin code
            </label>
            <input
              id={fieldId}
              value={typed}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="postal-code"
              enterKeyHint="go"
              placeholder="Pin code"
              autoFocus
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? problemId : undefined}
              className={cn(FIELD, "min-w-0 flex-1")}
            />
            {/* Never disabled while it asks: that drops the keyboard's place, and Esc then closed nothing. check() ignores a second tap. */}
            <button type="submit" aria-disabled={busy || undefined} aria-busy={busy || undefined} className={cn(PILL, "shrink-0 aria-disabled:opacity-60")}>
              Check
              <ArrowRight aria-hidden strokeWidth={1.75} className="size-4" />
            </button>
          </div>
          {problem ? (
            <p id={problemId} role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="flex items-center gap-2.5 text-muted-foreground">
          <MapPin aria-hidden strokeWidth={1.5} className="size-4 shrink-0" />
          {place ? (
            <span>
              Delivering to {place.city} {place.pin}
            </span>
          ) : null}
          <button ref={opener} type="button" onClick={open} className={TEXT_BUTTON}>
            {/* The row's pin already marks "Check your pin code"; Change gets its pencil. */}
            {place ? <ButtonIcon label="Change" /> : null}
            {place ? "Change" : "Check your pin code"}
          </button>
        </p>
      )}
    </div>
  );
}
