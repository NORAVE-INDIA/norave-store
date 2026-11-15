"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { PEOPLE_COOKIE } from "@/lib/analytics/ids-people";
import { duration, ease } from "@/lib/motion";

import { joinList, type ListRef } from "./join";

const BUTTON =
  "tracking-label inline-flex h-12 w-full items-center justify-center bg-foreground px-6 text-[0.7rem] uppercase text-background transition-[opacity,scale] duration-(--duration-base) hover:opacity-90 active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const LINK =
  "inline-flex min-h-11 items-center self-start text-sm text-muted-foreground underline decoration-current/40 underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type Props = {
  list: ListRef;
  /** The button words and the thank you line, from Mission Control or the store's own. */
  button: string;
  done: string;
  /** The line on how the details are used, already rendered from Markdown on the server. */
  children: React.ReactNode;
};

const subscribe = () => () => {};
/** True while this browser holds a one tap token. The page can read the flag; only the server reads the token. */
const readKnown = () => document.cookie.split("; ").includes(`${PEOPLE_COOKIE.known}=1`);

type Joined = { already: boolean; contact: string };

/** The loading shape: the button's own size, so nothing jumps when the real one arrives. */
export function NotifyJoinSkeleton() {
  return <Skeleton aria-hidden className="h-12 w-full" />;
}

/**
 * Notify me: one tap when this browser already knows the shopper's details, otherwise one small field for a mobile
 * number or an email, the line on how it is used and the button. Joining twice says so, and "Not you?" starts again
 * with other details.
 */
export function NotifyJoin({ list, button, done, children }: Props) {
  const router = useRouter();
  const known = useSyncExternalStore(subscribe, readKnown, () => null);
  const [other, setOther] = useState(false);
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState<Joined | null>(null);
  const still = useReducedMotion() ?? false;
  const fieldId = useId();
  const errorId = useId();

  const submit = async (typed: string) => {
    setPending(true);
    setError("");
    const out = await joinList(list, typed, website);
    setPending(false);
    if (out.ok) {
      setJoined({ already: out.already, contact: out.contact });
      setContact("");
      return;
    }
    if (out.reason === "closed") return router.refresh();
    if (out.reason === "contact_needed") {
      setOther(true);
      return;
    }
    setError(out.message);
  };

  if (known === null) return <NotifyJoinSkeleton />;
  const oneTap = known && !other;
  const view = joined ? "done" : oneTap ? "tap" : "form";

  return (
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
            <div role="status" className="flex flex-col gap-1">
              <p className="text-base leading-relaxed text-foreground">{joined.already ? "You are already on this list." : done}</p>
              {joined.contact ? <p className="text-sm tabular-nums text-muted-foreground">{joined.contact}</p> : null}
              <button
                type="button"
                className={LINK}
                onClick={() => {
                  setJoined(null);
                  setOther(true);
                  setError("");
                }}
              >
                Not you? Use another number or email
              </button>
            </div>
          ) : view === "tap" ? (
            <>
              <button type="button" disabled={pending} aria-busy={pending} onClick={() => void submit("")} className={BUTTON}>
                {button}
              </button>
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <button type="button" className={LINK} onClick={() => setOther(true)}>
                Not you? Use another number or email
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
              <label htmlFor={fieldId} className="tracking-label text-[0.7rem] uppercase text-muted-foreground">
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
                className="h-12 w-full border border-border-strong bg-transparent px-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              {/* A hidden field only a robot fills in. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              {error ? (
                <p id={errorId} role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <div className="text-sm leading-relaxed text-pretty text-muted-foreground">{children}</div>
              <button type="submit" disabled={pending} aria-busy={pending} className={BUTTON}>
                {button}
              </button>
            </form>
          )}
        </m.div>
      </AnimatePresence>
    </LazyMotion>
  );
}
