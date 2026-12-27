"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useId, useRef, useState, useSyncExternalStore } from "react";

import { BatchEmailsBox } from "@/components/shared/batch-emails-box";
import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { Skeleton, skeletonWidth } from "@/components/ui/skeleton";
import { useSignedIn } from "@/features/account/use-signed-in";
import { HONEYPOT, PEOPLE_COOKIE } from "@/lib/analytics/ids-people";
import { duration, ease } from "@/lib/motion";
import { SIGNUP_DEFAULTS } from "@/lib/notify-defaults";

import { joinList, type ListRef } from "./join";
import { ButtonIcon } from "@/components/shared/button-icon";

const BUTTON = SOLID_BUTTON;
const LINK = `${TEXT_BUTTON} self-start`;

const BOX_LABEL = "Also email me when any new batch opens";
const BOX_HINT = "Only about new batches. You can turn it off in your account at any time.";

type Props = {
  list: ListRef;
  /** The button words and the thank you line, from Mission Control or the store's own. */
  button: string;
  done: string;
  /** A signup's offers box: its words, or "" when Mission Control did not switch it on (step 15g). */
  offers?: string;
  /** The line on how the details are used, already rendered from Markdown on the server. */
  children: React.ReactNode;
};

const subscribe = () => () => {};
/** True while this browser holds a one tap token. The page can read the flag; only the server reads the token. */
const readKnown = () => document.cookie.split("; ").includes(`${PEOPLE_COOKIE.known}=1`);

/** Shown while the page asks the store to look again, after a list turned out to be open. */
const OPENED = "This piece has just opened. The page is updating.";
const BACK = "This size is back. The page is updating.";

/**
 * The loading shape: the first time form (its label, the field, the line on how details are used over two lines on a phone and one on a wide product page
 * and the button), so nothing jumps when the real form arrives. A one tap shopper gets a shorter button after it.
 */
export function NotifyJoinSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <div className="flex h-[1.0625rem] items-center">
        <Skeleton className="h-3 w-44" />
      </div>
      <Skeleton className="h-12 w-full v2:rounded-full" />
      <div className="flex flex-col">
        {[1, 3].map((i) => (
          <div key={i} className={`flex h-[1.4219rem] items-center ${i === 3 ? "lg:hidden" : ""}`}>
            <Skeleton className={`h-3 ${skeletonWidth(i)}`} />
          </div>
        ))}
      </div>
      {/* The button is a little taller in the new store. */}
      <Skeleton className="h-12 w-full v2:h-13 v2:rounded-full" />
    </div>
  );
}

/**
 * Notify me: one tap when this browser already knows the shopper's details, otherwise one small field for a mobile
 * number or an email, the line on how it is used and the button. Every join answers the same words, so nobody can
 * learn who is on a list, and "Not you?" starts again with other details.
 */
export function NotifyJoin({ list, button, done, offers = "", children }: Props) {
  const router = useRouter();
  const token = useSyncExternalStore(subscribe, readKnown, () => null);
  // Signed in, the account's own email is used: one tap, with nothing to type (S8b-3).
  const signedIn = useSignedIn();
  const known = token === null ? null : token || signedIn;
  const [other, setOther] = useState(false);
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState<{ contact: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [batchEmails, setBatchEmails] = useState(false);
  const [offersOn, setOffersOn] = useState(false);
  const still = useReducedMotion() ?? false;
  const fieldId = useId();
  const errorId = useId();
  // The done words take the keyboard focus when they appear, so a keyboard shopper is not left on a button that went.
  const lineRef = useRef<HTMLDivElement>(null);
  const focusDone = useCallback((el: HTMLParagraphElement | null) => el?.focus({ preventScroll: true }), []);

  const submit = async (typed: string) => {
    setPending(true);
    setError("");
    setNotice("");
    // A signed in one tap is a yes to this piece only; every new batch only when the box is ticked.
    // What the shopper saw is kept with their yes: the line under the field, or the button they tapped.
    const words = (typed !== "" && lineRef.current?.textContent?.trim()) || button;
    // Kept as shown: the box's words, and the line under them.
    const offersWords = offers && offersOn ? `${offers}\n${SIGNUP_DEFAULTS.offersHint}` : "";
    const out = await joinList(list, typed, website, typed === "" && signedIn && batchEmails, words, `${BOX_LABEL}. ${BOX_HINT}`, offersWords);
    setPending(false);
    if (out.ok) {
      setJoined({ contact: out.contact });
      setContact("");
      // "Not you?" starts again for someone else, whose choice is their own.
      setOffersOn(false);
      return;
    }
    if (out.reason === "closed") {
      // The route has already dropped the cached page, so the refresh shows the piece open.
      setNotice(list.kind === "variant" ? BACK : OPENED);
      return router.refresh();
    }
    if (out.reason === "contact_needed") {
      setOther(true);
      return;
    }
    setError(out.message);
  };

  const oneTap = known && !other;
  // Never ticked for the shopper; above the button, so it is chosen before the tap.
  const offersBox = offers ? <BatchEmailsBox checked={offersOn} onChange={setOffersOn} name="offers" label={offers} hint={SIGNUP_DEFAULTS.offersHint} /> : null;
  const view = joined ? "done" : oneTap ? "tap" : "form";

  const body = (
    <LazyMotion features={domAnimation}>
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={view}
          initial={still ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: duration.fast } }}
          transition={{ duration: duration.base, ease }}
          className="flex flex-col gap-3"
        >
          {view === "done" && joined ? (
            <div className="flex flex-col gap-1">
              <p ref={focusDone} tabIndex={-1} className="text-base leading-relaxed text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                {done}
              </p>
              {joined.contact ? <p className="text-sm tabular-nums text-muted-foreground">{joined.contact}</p> : null}
              <button
                type="button"
                className={LINK}
                onClick={() => {
                  setJoined(null);
                  setOther(true);
                  setError("");
                  setNotice("");
                }}
              >
                <ButtonIcon label="Not you? Use another number or email" />
                Not you? Use another number or email
              </button>
            </div>
          ) : view === "tap" ? (
            <>
              {offersBox}
              <button type="button" disabled={pending} aria-busy={pending} onClick={() => void submit("")} className={BUTTON}>
                <ButtonIcon label={button} />
                {button}
              </button>
              {/* A signup is already a yes to every new batch, so it needs no box. */}
              {signedIn && !token && list.kind !== "signup" ? (
                <BatchEmailsBox
                  checked={batchEmails}
                  onChange={setBatchEmails}
                  label={BOX_LABEL}
                  hint={BOX_HINT}
                />
              ) : null}
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
              <button type="button" className={LINK} onClick={() => setOther(true)}>
                <ButtonIcon label={signedIn && !token ? "Use a mobile number or another email" : "Not you? Use another number or email"} />
                {signedIn && !token ? "Use a mobile number or another email" : "Not you? Use another number or email"}
              </button>
            </>
          ) : (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit(contact.trim());
              }}
              className="flex flex-col gap-3"
            >
              <label htmlFor={fieldId} className={FIELD_LABEL}>
                Mobile number or email
              </label>
              <input
                id={fieldId}
                name="contact"
                type="text"
                inputMode="email"
                autoComplete="on"
                autoFocus={other}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                maxLength={300}
                className={FIELD}
              />
              {/* A hidden field only a robot fills in. Out of sight, out of the tab order and out of reach of browsers and password managers, so a real shopper never fills it by accident. */}
              <div aria-hidden inert className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <input
                  type="text"
                  name={HONEYPOT}
                  tabIndex={-1}
                  autoComplete="off"
                  data-1p-ignore
                  data-lpignore="true"
                  data-form-type="other"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>
              {error ? (
                <p id={errorId} role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
              <div ref={lineRef} className="text-sm leading-relaxed text-pretty text-muted-foreground">
                {children}
              </div>
              {offersBox}
              <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON}>
                <ButtonIcon label={button} />
                {button}
              </button>
            </form>
          )}
        </m.div>
      </AnimatePresence>
    </LazyMotion>
  );

  return (
    <>
      {/* Always in the page, outside the part that animates, so a screen reader hears these words when they change. */}
      <p role="status" className="sr-only">
        {joined ? done : notice}
      </p>
      {known === null ? <NotifyJoinSkeleton /> : body}
    </>
  );
}
