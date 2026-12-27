"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useCallback, useId, useRef, useState, useTransition } from "react";

import { BatchEmailsBox } from "@/components/shared/batch-emails-box";
import { ButtonIcon } from "@/components/shared/button-icon";
import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { NAME_MAX, nameOk, type Shopper, type Sizes, sizesSchema, tidyName } from "@/lib/api/account";
import { duration, ease } from "@/lib/motion";

import { AboutFields, type AboutValues, cleanAbout, sameAbout } from "./about-fields";
import { messageWords } from "./message-choices";
import { PicturePicker } from "./picture-picker";
import { goSignInAgain, leaveForHome, sendAccount } from "./send";
import { SizesSection } from "./sizes-section";

type Step = "you" | "about" | "sizes" | "letters";

const TITLES: Record<Step, string> = { you: "Your picture and name", about: "A little about you", sizes: "Your sizes", letters: "Emails from us" };
const LINES: Record<Step, string> = {
  you: "Your name is the one thing we need. It goes on your orders and on every note we send you.",
  about: "All of it is optional. It tells us who we make for, and we send a short note on your birthday. It is never shown on the store.",
  sizes: "Optional, and you can change them in your account at any time.",
  letters: "One last thing. Both are off unless you turn them on.",
};

const BATCH = messageWords("batch_emails", "welcome");
const OFFERS = messageWords("offers_emails", "welcome");

/** checkout: the welcome on the way to checkout (U1), the name alone, then straight on to the address. */
type Props = { me: Shopper; mark: string; next: string; checkout?: boolean };

/**
 * The welcome (onboarding): every account passes it until it has a name, and the store's pages send an account without
 * one back here. Four short steps: the picture and the name (the one thing asked for, never skipped), about you, sizes
 * and the emails about new batches and offers (each optional). Every answer is kept the moment its step is left, so a refresh or a
 * second tab starts from what was already saved. On the way to checkout it asks for the name alone, the picture and the
 * rest wait for Your account, and the page above shows checkout's steps instead of this count (U1).
 */
export function Onboarding({ me: start, mark, next, checkout = false }: Props) {
  const router = useRouter();
  const still = useReducedMotion();
  const [me, setMe] = useState(start);
  const [step, setStep] = useState<Step>("you");
  const [dir, setDir] = useState(1);
  const [name, setName] = useState(start.name);
  const [nameError, setNameError] = useState("");
  const [about, setAbout] = useState<AboutValues>(() => cleanAbout(start.profile));
  const [sizes, setSizes] = useState<Sizes | null | undefined>(undefined);
  const [batch, setBatch] = useState(start.batch_emails);
  const [offers, setOffers] = useState(start.offers_emails);
  const [saving, setSaving] = useState(false);
  // Held while the next page opens, and let go again if it never does, so a second tap sends nothing twice.
  const [leaving, startLeaving] = useTransition();
  const pending = saving || leaving;
  const [error, setError] = useState("");
  const moved = useRef(false);
  const nameId = useId();
  const nameErrorId = useId();
  const here = next === "/" ? "/account/welcome" : `/account/welcome?next=${encodeURIComponent(next)}`;

  // Always four steps, so the count never changes on the way; without size charts the sizes step says so in a line.
  const steps: Step[] = checkout ? ["you"] : ["you", "about", "sizes", "letters"];
  const at = steps.indexOf(step);

  // A new step takes the focus on its heading once it is on screen, so a keyboard or screen reader user starts at its
  // top. Stable, so it runs only when a heading arrives, never while typing.
  const heading = useCallback((el: HTMLHeadingElement | null) => {
    if (el && moved.current) el.focus();
  }, []);

  const go = (to: Step, forward: boolean) => {
    moved.current = true;
    setDir(forward ? 1 : -1);
    setError("");
    setStep(to);
  };
  const forward = () => go(steps[at + 1] ?? "letters", true);

  const send = async (method: "PATCH" | "PUT", path: "/api/account" | "/api/account/about", body: Record<string, unknown>) => {
    setSaving(true);
    setError("");
    const res = await sendAccount(method, path, body);
    setSaving(false);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") goSignInAgain(here);
      else setError(res.message);
      return false;
    }
    return true;
  };

  const loadSizes = async () => {
    try {
      const res = await fetch("/api/account/sizes", { credentials: "same-origin", cache: "no-store" });
      setSizes(res.ok ? (sizesSchema.safeParse(await res.json()).data ?? null) : null);
    } catch {
      setSizes(null);
    }
  };

  const submitName = async () => {
    const clean = tidyName(name);
    if (!nameOk(clean)) return setNameError("Please write your name, so we know what to call you.");
    setNameError("");
    if (clean !== me.name || me.needs_name) {
      if (!(await send("PATCH", "/api/account", { name: clean }))) return;
      setMe((m) => ({ ...m, name: clean, needs_name: false }));
      setName(clean);
    }
    if (checkout) return startLeaving(() => router.replace(next));
    // The sizes open only once the account has its name.
    if (sizes === undefined) void loadSizes();
    forward();
  };

  const submitAbout = async () => {
    const clean = cleanAbout(about);
    if (!sameAbout(clean, me.profile)) {
      if (!(await send("PUT", "/api/account/about", clean))) return;
      setMe((m) => ({ ...m, profile: { ...m.profile, ...clean } }));
    }
    forward();
  };

  const finish = async () => {
    // One at a time, each kept with its own words. What was saved is remembered, so a second try sends only the rest.
    if (batch !== me.batch_emails) {
      if (!(await send("PATCH", "/api/account", { batch_emails: batch, place: "welcome", words: BATCH.words }))) return;
      setMe((m) => ({ ...m, batch_emails: batch }));
    }
    if (offers !== me.offers_emails) {
      if (!(await send("PATCH", "/api/account", { offers_emails: offers, place: "welcome", words: OFFERS.words }))) return;
      setMe((m) => ({ ...m, offers_emails: offers }));
    }
    startLeaving(() => router.replace(next));
  };

  const signOut = async () => {
    setSaving(true);
    await sendAccount("POST", "/api/account/sign-out", {});
    leaveForHome();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    if (step === "you") void submitName();
    else if (step === "about") void submitAbout();
    else if (step === "sizes") forward();
    else void finish();
  };

  const slide = {
    initial: still ? { opacity: 0 } : { opacity: 0, x: dir * 24 },
    animate: { opacity: 1, x: 0, transition: { duration: duration.base, ease } },
    exit: still ? { opacity: 0, transition: { duration: duration.fast } } : { opacity: 0, x: dir * -12, transition: { duration: duration.fast, ease } },
  };
  const main = checkout || step !== "letters" ? "Continue" : "Done";

  return (
    <LazyMotion features={domAnimation}>
      <div className="flex flex-col gap-6">
        {checkout ? null : (
          <div className="flex flex-col gap-2.5">
            <p className={FIELD_LABEL}>
              Step {at + 1} of {steps.length}
            </p>
            <div aria-hidden className="h-px w-full overflow-hidden bg-border">
              <m.div className="h-full origin-left bg-foreground" initial={false} animate={{ scaleX: (at + 1) / steps.length }} transition={{ duration: still ? 0 : duration.base, ease }} />
            </div>
          </div>
        )}
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6 overflow-x-clip">
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={step} className="flex flex-col gap-6" {...slide}>
              <div className="flex flex-col gap-2">
                <h2 ref={heading} tabIndex={-1} className="font-display text-2xl text-balance text-foreground outline-none">
                  {checkout ? "Your name" : TITLES[step]}
                </h2>
                {/* From checkout the page's own line already says why the name is needed. */}
                {checkout ? null : <p className="text-sm text-pretty text-muted-foreground">{LINES[step]}</p>}
              </div>
              {step === "you" ? (
                <>
                  {checkout ? null : <PicturePicker me={me} mark={mark} name={name} here={here} onSaved={setMe} />}
                  <div className="flex flex-col gap-3">
                    <label htmlFor={nameId} className={FIELD_LABEL}>
                      {/* From checkout this name starts the address too, so it asks for the full name. */}
                      {checkout ? "Full name" : "Your name"}
                    </label>
                    <input
                      id={nameId}
                      name="name"
                      type="text"
                      autoComplete="name"
                      enterKeyHint="next"
                      required
                      value={name}
                      maxLength={NAME_MAX}
                      onChange={(e) => {
                        setName(e.target.value);
                        setNameError("");
                      }}
                      aria-invalid={nameError ? true : undefined}
                      aria-describedby={nameError ? nameErrorId : undefined}
                      className={FIELD}
                    />
                    <Reveal show={nameError !== ""}>
                      <p id={nameErrorId} role="alert" className="text-sm text-destructive">
                        {nameError}
                      </p>
                    </Reveal>
                  </div>
                </>
              ) : null}
              {step === "about" ? <AboutFields value={about} onChange={setAbout} disabled={pending} /> : null}
              {step === "sizes" ? sizes === undefined ? <SizesSkeleton /> : <SizesSection initial={sizes} /> : null}
              {step === "letters" ? (
                <>
                  <BatchEmailsBox checked={batch} onChange={setBatch} label={BATCH.label} hint={BATCH.hint} />
                  <BatchEmailsBox name="offers_emails" checked={offers} onChange={setOffers} label={OFFERS.label} hint={OFFERS.hint} />
                </>
              ) : null}
            </m.div>
          </AnimatePresence>
          <Reveal show={error !== ""}>
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          </Reveal>
          <div className="flex flex-col gap-2">
            <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
              <ButtonIcon label={pending ? "Saving" : main} />
              {pending ? "Saving" : main}
            </button>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
              {at > 0 ? (
                <button type="button" disabled={pending} onClick={() => go(steps[at - 1], false)} className={TEXT_BUTTON}>
                  <ButtonIcon label="Back" />
                  Back
                </button>
              ) : null}
              {step === "about" ? (
                <button type="button" disabled={pending} onClick={forward} className={TEXT_BUTTON}>
                  <ButtonIcon label="Skip" />
                  Skip
                </button>
              ) : null}
              {step === "you" ? (
                <button type="button" disabled={pending} onClick={() => void signOut()} className={TEXT_BUTTON}>
                  <ButtonIcon label="Sign out" />
                  Not now, sign out
                </button>
              ) : null}
            </div>
          </div>
        </form>
      </div>
    </LazyMotion>
  );
}

/** A line that unfolds when it has something to say and folds away again. */
function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
  const still = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <m.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1, transition: { duration: still ? 0 : duration.base, ease } }}
          exit={{ height: 0, opacity: 0, transition: { duration: still ? 0 : duration.fast } }}
          className="overflow-hidden"
        >
          {children}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

/** The sizes while they load: the same rows as the sizes step. */
export function SizesSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4">
      <Skeleton className={`h-4 rounded-sm ${skeletonWidth(1)}`} />
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {[0, 2, 3].map((i) => (
          <li key={i} className="flex min-h-16 items-center justify-between gap-4 py-3">
            <Skeleton className={`h-3.5 max-w-40 rounded-sm ${skeletonWidth(i)}`} />
            <Skeleton className="h-11 w-32 rounded-sm v2:rounded-full" />
          </li>
        ))}
      </ul>
    </div>
  );
}
