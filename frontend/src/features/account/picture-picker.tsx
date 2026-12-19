"use client";

import { Camera, UserRound } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRef, useState } from "react";

import { FIELD_LABEL } from "@/components/shared/solid-button";
import { type Shopper, shopperSchema } from "@/lib/api/account";
import { arrowsMoveFocus } from "@/lib/focus";
import { duration, ease } from "@/lib/motion";
import { PICTURES, pictureFile } from "@/lib/pictures";
import { cn } from "@/lib/utils";

import { Avatar, initialOf, pictureChanged } from "./avatar";
import { goSignInAgain, sendAccount } from "./send";
import { squarePhoto } from "./square-photo";

/** One round choice: 48 wide, so a thumb finds it, ringed in ink when chosen. The ring is CSS, so twelve hold no motion state. */
const CHOICE =
  "relative size-12 shrink-0 overflow-hidden rounded-full outline-none ring-offset-2 ring-offset-background transition-[box-shadow,scale] duration-(--duration-base) active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none disabled:opacity-60";

type Props = {
  me: Shopper;
  /** This sign in's mark, for the shopper's own picture address. */
  mark: string;
  /** The name as typed now, for the initial. */
  name: string;
  /** Where to come back to when the session turned out to have ended. */
  here: string;
  onSaved: (me: Shopper) => void;
};

/**
 * The account picture (onboarding O3), after Kokonut UI's Avatar Picker: the chosen picture large on top, the choices
 * in a row under it. Google's photo (when Google gave one), their own photo, their initial, or one of the NORAVÉ
 * pictures. A tap saves at once; the header and the rest of the page show it straight away.
 */
export function PicturePicker({ me, mark, name, here, onSaved }: Props) {
  const [picture, setPicture] = useState(me.profile.picture);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const still = useReducedMotion();
  const google = me.photo !== "";
  const own = `/api/account/photo?s=${encodeURIComponent(mark)}`;

  const done = (body: unknown, next: string, text: string) => {
    const parsed = shopperSchema.safeParse(body);
    if (parsed.success) onSaved(parsed.data);
    setPicture(next);
    pictureChanged();
    setSaid({ text, bad: false });
  };

  const choose = async (next: string) => {
    if (busy || next === picture) return;
    setBusy(true);
    setSaid(null);
    const res = await sendAccount("PUT", "/api/account/picture", { picture: next });
    setBusy(false);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") return goSignInAgain(here);
      return setSaid({ text: res.message, bad: true });
    }
    setPreview("");
    done(res.body, next, "Picture saved.");
  };

  const upload = async (f: File | undefined) => {
    if (!f || busy) return;
    setBusy(true);
    setSaid(null);
    const small = await squarePhoto(f);
    if (!small) {
      setBusy(false);
      return setSaid({ text: "That picture could not be opened. Please choose another.", bad: true });
    }
    const res = await sendAccount("POST", "/api/account/picture", { photo: small.data });
    setBusy(false);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") return goSignInAgain(here);
      return setSaid({ text: res.message, bad: true });
    }
    setPreview(small.preview);
    done(res.body, "upload", "Photo saved.");
  };

  // The large circle: a NORAVÉ picture's file, the photo just chosen, the shopper's own address (their photo or
  // Google's), or the initial.
  const set = pictureFile(picture);
  const big = set ?? (picture === "upload" && preview ? preview : undefined);
  const showsPhoto = set !== null || picture === "upload" || (picture === "" && google);

  return (
    <LazyMotion features={domAnimation}>
      <div className="flex flex-col items-center gap-5">
        <div className="grid size-28 place-items-center">
          <AnimatePresence initial={false} mode="popLayout">
            <m.div
              key={`${picture}${preview ? "+" : ""}`}
              initial={still ? { opacity: 0 } : { opacity: 0, scale: 0.94, filter: "blur(4px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: duration.base, ease } }}
              exit={{ opacity: 0, transition: { duration: duration.fast } }}
              className="[grid-area:1/1]"
            >
              <Avatar mark={mark} src={big} name={name} hasPhoto={showsPhoto} className="size-28 text-5xl" />
            </m.div>
          </AnimatePresence>
        </div>
        <fieldset className="flex w-full min-w-0 flex-col" disabled={busy}>
          <legend className={cn(FIELD_LABEL, "mb-3 w-full text-center")}>Your picture</legend>
          <div role="radiogroup" aria-label="Your picture" onKeyDown={arrowsMoveFocus} className="flex flex-wrap justify-center gap-3">
            {google ? (
              <Choice label="Your Google photo" on={picture === ""} onPick={() => void choose("")}>
                <Avatar mark={mark} src={`${own}&google=1`} hasPhoto name={name} className="size-12" />
              </Choice>
            ) : null}
            <Choice label="Your own photo" on={picture === "upload"} onPick={() => file.current?.click()}>
              <span className="grid size-full place-items-center bg-muted text-foreground">
                <Camera aria-hidden strokeWidth={1.5} className="size-5" />
              </span>
            </Choice>
            <Choice label="Your initial" on={picture === "initial" || (picture === "" && !google)} onPick={() => void choose("initial")}>
              <span className="grid size-full place-items-center bg-foreground font-display text-lg text-background">{initialOf(name) || <UserRound aria-hidden strokeWidth={1.5} className="size-5" />}</span>
            </Choice>
            {PICTURES.map((p) => (
              <Choice key={p.name} label={p.label} on={picture === `set:${p.name}`} onPick={() => void choose(`set:${p.name}`)}>
                {/* eslint-disable-next-line @next/next/no-img-element -- small fixed house pictures, already sized */}
                <img src={`/avatars/${p.name}.webp`} alt="" width={48} height={48} loading="lazy" decoding="async" className="size-full object-cover" />
              </Choice>
            ))}
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </fieldset>
        <p className="-mt-2 text-center text-xs text-pretty text-muted-foreground">Your picture also shows beside the reviews you write.</p>
        <p role="status" aria-live="polite" className={cn("min-h-5 text-sm", said?.bad ? "text-foreground" : "text-muted-foreground")}>
          {busy ? "Saving" : (said?.text ?? "")}
        </p>
      </div>
    </LazyMotion>
  );
}

function Choice({ label, on, onPick, children }: { label: string; on: boolean; onPick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} aria-label={label} title={label} onClick={onPick} className={cn(CHOICE, on ? "ring-2 ring-foreground" : "ring-1 ring-border hover:ring-foreground/50")}>
      {children}
    </button>
  );
}
