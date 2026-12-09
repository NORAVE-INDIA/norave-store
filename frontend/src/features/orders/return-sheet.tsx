"use client";

import { X } from "lucide-react";
import { useId, useState } from "react";

import { BOTTOM_SHEET, FIELD_LABEL, NOTE, OUTLINE_BUTTON, SOLID_BUTTON } from "@/components/shared/solid-button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { SizePicker } from "@/features/products/size-picker";
import { track } from "@/lib/analytics/track";
import { MAX_RETURN_PHOTOS, type OrderPage, RETURN_REASON_WORDS, RETURN_REASONS, type ReturnReason, orderPageSchema } from "@/lib/api/checkout";
import { formatInstantDay } from "@/lib/format/date";
import type { ProductVariant } from "@/lib/api/products";
import { cn } from "@/lib/utils";

import { smallerPhoto } from "./return-photo";

type Line = OrderPage["lines"][number];
/** What the shopper chose for one piece: why, and for another size the size. */
export type Pick = { reason: ReturnReason | ""; size: string };
type Photo = { data: string; preview: string };

/** The last day a request can be made: the day before the window closes, IST. */
export function lastDay(until: string): string {
  return formatInstantDay(new Date(new Date(until).getTime() - 1).toISOString());
}

/** The sizes a piece can change to, as the size buttons take them: a size not free now is shown struck through. */
function sizeChips(l: Line): ProductVariant[] {
  return l.sizes.map((s) => ({ id: s.variant_id, sku: "", size: s.size, colour: null, price_paise: 0, mrp_paise: null, stock: s.available ? "in_stock" : "sold_out", left: null }));
}

/** The request as the store API takes it, or null while a choice is still missing. */
export function requestOf(lines: readonly Line[], picks: Record<string, Pick>, photos: readonly Photo[]) {
  const chosen = lines.filter((l) => picks[l.variant_id]);
  if (chosen.length === 0) return null;
  const out = [];
  for (const l of chosen) {
    const p = picks[l.variant_id];
    if (!p.reason || (p.reason === "size" && !p.size)) return null;
    out.push({ variant_id: l.variant_id, quantity: l.quantity, reason: p.reason, ...(p.reason === "size" ? { new_variant_id: p.size } : {}) });
  }
  if (out.some((l) => l.reason !== "size") && photos.length === 0) return null;
  return { lines: out, photos: photos.map((p) => p.data) };
}

/**
 * Return or exchange (5b1): the pieces that can still go back, each with why, a size for an exchange, and photos when
 * a piece is damaged or wrong. Sends the request; onSent hears the number it got.
 */
export function ReturnSheet({ order, open, onOpenChange, onSent }: { order: OrderPage; open: boolean; onOpenChange: (o: boolean) => void; onSent: (order: OrderPage | null) => void }) {
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState("");
  const base = useId();
  const lines = order.lines.filter((l) => !l.in_return && l.variant_id);
  const needPhotos = Object.values(picks).some((p) => p.reason === "damaged" || p.reason === "wrong");
  const request = requestOf(lines, picks, photos);

  const toggle = (id: string, on: boolean) =>
    setPicks((p) => {
      const next = { ...p };
      if (on) next[id] = { reason: "", size: "" };
      else delete next[id];
      return next;
    });
  const choose = (id: string, change: Partial<Pick>) => setPicks((p) => ({ ...p, [id]: { ...p[id], ...change } }));

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    setReading(true);
    setProblem("");
    const room = MAX_RETURN_PHOTOS - photos.length;
    const made: Photo[] = [];
    for (const f of Array.from(files).slice(0, room)) {
      const p = await smallerPhoto(f);
      if (p) made.push(p);
    }
    setReading(false);
    if (made.length < Math.min(files.length, room)) setProblem("One of the photos could not be opened. Please choose it again or take another.");
    setPhotos((p) => [...p, ...made].slice(0, MAX_RETURN_PHOTOS));
  };

  const send = async () => {
    if (!request) return;
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch(`/api/orders/${order.number}/returns`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(request),
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as unknown;
      const error = (json as { error?: { code?: string; message?: string } } | null)?.error;
      // Already in progress: a first tap that went through while its answer was lost, or another tab. It is theirs, so show it.
      if (res.status === 409 && error?.code === "RETURN_OPEN") {
        onSent(null);
        return;
      }
      if (!res.ok) {
        setProblem(error?.message || "That did not go through. Please try again in a moment.");
        return;
      }
      // Live in Mission Control names it "asked to return" or "asked to exchange" (5b2); no order or piece is sent.
      track("return_asked", { exchange: request.lines.some((l) => l.reason === "size"), pieces: request.lines.length });
      setPicks({});
      setPhotos([]);
      const sent = orderPageSchema.safeParse(json);
      onSent(sent.success ? sent.data : null);
    } catch {
      setProblem("That did not go through. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <SheetContent side="bottom" className={cn(BOTTOM_SHEET, "max-h-[92dvh] overflow-y-auto")}>
        <div className="flex flex-col gap-2">
          <SheetTitle className="font-luxe text-3xl font-light text-ink">Return or exchange</SheetTitle>
          <SheetDescription className="text-sm text-pretty text-muted-foreground">
            Choose the pieces from {order.number} and tell us why. A size exchange is for an unworn piece with its tags. We arrange the pickup at no cost to you
            {order.return_until ? (
              <>
                , and you can ask until <span className="whitespace-nowrap">{lastDay(order.return_until)}</span>
              </>
            ) : null}
            .
          </SheetDescription>
        </div>
        <fieldset className="flex flex-col divide-y divide-border border-y border-border" disabled={busy}>
          <legend className={cn(FIELD_LABEL, "mb-2")}>Which pieces?</legend>
          {lines.map((l) => {
            const p = picks[l.variant_id];
            const free = l.sizes.some((s) => s.available);
            return (
              <div key={l.variant_id} className="flex flex-col gap-3 py-4">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
                  <input type="checkbox" checked={!!p} onChange={(e) => toggle(l.variant_id, e.target.checked)} className="size-4 accent-foreground" />
                  <span>
                    <span className="font-luxe text-base text-ink">{l.name}</span>
                    <span className="text-muted-foreground"> · {[l.size, l.colour, l.quantity > 1 ? `${l.quantity} pieces` : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
                {p ? (
                  <div className="flex flex-col gap-1 pl-7">
                    <p className={FIELD_LABEL} id={`${base}-${l.variant_id}-why`}>
                      Why?
                    </p>
                    <div role="radiogroup" aria-labelledby={`${base}-${l.variant_id}-why`} className="flex flex-col">
                      {RETURN_REASONS.map((r) => (
                        <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
                          <input type="radio" name={`${base}-${l.variant_id}`} checked={p.reason === r} onChange={() => choose(l.variant_id, { reason: r, size: "" })} className="size-4 accent-foreground" />
                          {RETURN_REASON_WORDS[r]}
                        </label>
                      ))}
                    </div>
                    {p.reason === "size" ? (
                      free ? (
                        <div className="mt-2 flex flex-col gap-2">
                          <p className={FIELD_LABEL}>The size you would like</p>
                          <SizePicker variants={sizeChips(l)} selectedId={p.size || null} onSelect={(id) => choose(l.variant_id, { size: id })} label={`New size for ${l.name}`} />
                          {p.size ? <p className="text-sm text-muted-foreground">We hold this size for you while your piece comes back.</p> : null}
                        </div>
                      ) : (
                        <p className={cn(NOTE, "mt-2 text-sm text-pretty text-foreground")}>
                          No other size of this piece is free just now. Choose Help with this order and our team will find a way with you.
                        </p>
                      )
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </fieldset>
        {needPhotos ? (
          <div className="flex flex-col gap-3">
            <p className={FIELD_LABEL}>Photos of the piece</p>
            <p className="text-sm text-pretty text-muted-foreground">Up to {MAX_RETURN_PHOTOS} photos, so our team can see what happened. Show the whole piece and the mark up close.</p>
            {photos.length > 0 ? (
              <ul className="grid list-none grid-cols-4 gap-2">
                {photos.map((ph, i) => (
                  <li key={ph.preview.slice(-24) + i} className="relative aspect-square overflow-hidden border border-border v2:rounded-inner">
                    {/* A photo still on the shopper's phone, never a store image, so a plain img. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={ph.preview} alt={`Photo ${i + 1}`} className="size-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((all) => all.filter((_, j) => j !== i))}
                      disabled={busy}
                      aria-label={`Remove photo ${i + 1}`}
                      className="absolute top-0 right-0 flex size-11 items-start justify-end p-1.5 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex size-6 items-center justify-center rounded-full bg-background text-foreground">
                        <X className="size-3.5" aria-hidden />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {photos.length < MAX_RETURN_PHOTOS ? (
              <label className={cn(OUTLINE_BUTTON, "cursor-pointer has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring", (busy || reading) && "pointer-events-none opacity-50")}>
                {reading ? "Preparing your photos" : photos.length > 0 ? "Add another photo" : "Add photos"}
                <input type="file" accept="image/*" multiple className="sr-only" disabled={busy || reading} onChange={(e) => void addPhotos(e.target.files).then(() => (e.target.value = ""))} />
              </label>
            ) : null}
          </div>
        ) : null}
        {problem ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        <button type="button" onClick={send} disabled={busy || reading || !request} className={SOLID_BUTTON}>
          {busy ? "Sending" : "Send request"}
        </button>
      </SheetContent>
    </Sheet>
  );
}
