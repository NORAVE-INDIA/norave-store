"use client";

import { X } from "lucide-react";
import { type Dispatch, type SetStateAction, useState } from "react";

import { OUTLINE_BUTTON } from "@/components/shared/solid-button";
import { cn } from "@/lib/utils";

import { smallerPhoto } from "./return-photo";
import { ButtonIcon } from "@/components/shared/button-icon";

/** A photo the shopper chose: the base64 the store API takes, and a preview address to show. */
export type Photo = { data: string; preview: string };

/**
 * The shopper's photos for Return or exchange (5b1) and for a review (Phase 8): the chosen ones in a row, each with a
 * remove button, and a button to add more, made smaller on the phone before they are sent. onReading says while
 * photos are being prepared, so the sheet holds its send button; onProblem hears a photo that could not be opened.
 */
export function PhotoPicker({
  photos,
  setPhotos,
  max,
  limit,
  busy,
  onReading,
  onProblem,
}: {
  photos: readonly Photo[];
  setPhotos: Dispatch<SetStateAction<Photo[]>>;
  max: number;
  /** The most one photo may weigh as sent; a return's own limit when left out. */
  limit?: number;
  busy: boolean;
  onReading: (reading: boolean) => void;
  onProblem: (problem: string) => void;
}) {
  const [reading, setReading] = useState(false);
  const read = (on: boolean) => {
    setReading(on);
    onReading(on);
  };

  const add = async (files: FileList | null) => {
    if (!files) return;
    read(true);
    onProblem("");
    const room = max - photos.length;
    const made: Photo[] = [];
    for (const f of Array.from(files).slice(0, room)) {
      const p = await smallerPhoto(f, limit);
      if (p) made.push(p);
    }
    read(false);
    if (made.length < Math.min(files.length, room)) onProblem("One of the photos could not be opened. Please choose it again or take another.");
    setPhotos((p) => [...p, ...made].slice(0, max));
  };

  return (
    <>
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
      {photos.length < max ? (
        <label className={cn(OUTLINE_BUTTON, "cursor-pointer has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring", (busy || reading) && "pointer-events-none opacity-50")}>
          <ButtonIcon label={reading ? "Preparing your photos" : "Add photos"} />
          {reading ? "Preparing your photos" : photos.length > 0 ? "Add another photo" : "Add photos"}
          <input type="file" accept="image/*" multiple className="sr-only" disabled={busy || reading} onChange={(e) => void add(e.target.files).then(() => (e.target.value = ""))} />
        </label>
      ) : null}
    </>
  );
}
