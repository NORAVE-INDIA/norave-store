"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useId, useRef, useState } from "react";

import { FIELD, FIELD_LABEL, OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { duration, ease, spring } from "@/lib/motion";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

import { useBag, useBagActions } from "./bag-provider";
import { CodeOffers } from "./code-offers";
import { ButtonIcon } from "@/components/shared/button-icon";

const TRY_AGAIN = "The code could not be checked just now. Please try again.";

/**
 * The redeem code box, the same in the bag and at checkout (Phase 7). One code at a time: the code that applies with
 * Remove; a kept code that gives nothing yet, with why; or "Have a code?", which opens a field. A wrong code is said
 * beside the field and nothing is kept. onChanged runs after every change the store took (checkout reads its order
 * again), and the store's answer is the bag, so the drawer shows the new prices at once. Under it, the codes this
 * shopper may use here (G2), read from the bag.
 */
export function CodeBox({ code, tried, problem, onChanged, className }: { code: string; tried: string; problem: string; onChanged?: () => void; className?: string }) {
  const { code: change } = useBagActions();
  const bag = useBag().data;
  // Checkout is drawn on the server, where the bag is never read; the header may have read it before this wakes up.
  const offers = (useHydrated() && bag?.offers) || [];
  const still = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  // A second tap in the same moment never sends the code twice.
  const sending = useRef(false);
  // Where focus goes once the next view is in: the view it was in has gone, so a keyboard shopper is never dropped.
  const focusNext = useRef<"remove" | "ask" | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Said to a screen reader, from a region that is always there (one that appears already filled is often skipped).
  const [said, setSaid] = useState("");
  // The pill settles only when the shopper has just applied the code here, never when the box opens with it.
  const [justApplied, setJustApplied] = useState(false);
  const id = useId();
  const busy = change.isPending;

  const send = async (value: string) => {
    if (sending.current) return;
    sending.current = true;
    setError("");
    try {
      const bag = await change.mutateAsync({ text: value });
      if (value && !bag.code && !bag.code_keep) {
        setError(bag.code_problem || "That code does not work.");
        inputRef.current?.focus();
      } else {
        setOpen(false);
        setText("");
        focusNext.current = value ? "remove" : "ask";
        setJustApplied(Boolean(bag.code));
        setSaid(!value ? "Code removed." : bag.code ? `Code ${bag.code} applied.` : bag.code_problem);
      }
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : TRY_AGAIN);
    } finally {
      sending.current = false;
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError("Please type the code first.");
      inputRef.current?.focus();
      return;
    }
    void send(text.trim());
  };

  const takeFocus = (el: HTMLElement | null, which: "remove" | "ask") => {
    if (el && focusNext.current === which) {
      focusNext.current = null;
      el.focus();
    }
  };

  // A wrong code just tried stays in the field with its reason; a kept one shows as a line with Remove.
  const shown = code || (!open && problem ? tried : "");
  const view = shown ? "kept" : "ask";

  return (
    <LazyMotion features={domAnimation}>
      <div className={cn("flex flex-col", className)}>
        <AnimatePresence mode="wait" initial={false}>
          <m.div
            key={view}
            initial={still ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: duration.fast } }}
            transition={{ duration: duration.base, ease }}
          >
            {shown ? (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex min-w-0 items-baseline gap-3 text-sm text-foreground">
                    <span className={FIELD_LABEL}>Code</span>
                    {code ? (
                      // The code that applies settles into a pill (Phase 7c); a page that opens with it shows it settled.
                      <m.span
                        className="truncate rounded-full border border-foreground/60 px-2.5 py-0.5 font-medium tracking-wide"
                        initial={justApplied && !still ? { scale: 0.94, opacity: 0 } : false}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={still ? { duration: 0 } : spring}
                      >
                        {shown}
                      </m.span>
                    ) : (
                      <span className="truncate font-medium tracking-wide">{shown}</span>
                    )}
                  </p>
                  <button
                    ref={(el) => takeFocus(el, "remove")}
                    type="button"
                    onClick={() => void send("")}
                    disabled={busy}
                    aria-label={`Remove the code ${shown}`}
                    className={cn(TEXT_BUTTON, "tracking-label shrink-0 text-[0.7rem] uppercase")}
                  >
                    <ButtonIcon label="Remove" />
                    Remove
                  </button>
                </div>
                {!code && problem ? <p className="text-sm text-pretty text-foreground">{problem}</p> : null}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  ref={(el) => takeFocus(el, "ask")}
                  type="button"
                  aria-expanded={open}
                  aria-controls={`${id}-form`}
                  onClick={() => {
                    setOpen((o) => !o);
                    setError("");
                  }}
                  className={cn(TEXT_BUTTON, "self-start")}
                >
                  <ButtonIcon label="Have a code?" />
                  Have a code?
                </button>
                {open ? (
                  <form id={`${id}-form`} onSubmit={submit} noValidate className="flex flex-col gap-2">
                    <label htmlFor={`${id}-code`} className={FIELD_LABEL}>
                      Code
                    </label>
                    <div className="flex gap-2">
                      <input
                        ref={inputRef}
                        id={`${id}-code`}
                        value={text}
                        onChange={(e) => {
                          // Codes never hold a space, so a typed or pasted one is dropped (owner, 9 Dec 2026).
                          setText(e.target.value.replace(/\s+/g, ""));
                          if (error) setError("");
                        }}
                        autoFocus
                        autoComplete="off"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        enterKeyHint="go"
                        maxLength={40}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? `${id}-error` : undefined}
                        className={cn(FIELD, "min-w-0 flex-1 uppercase")}
                      />
                      <button type="submit" disabled={busy} aria-busy={busy} className={cn(OUTLINE_BUTTON, "w-auto shrink-0 px-5")}>
                        <ButtonIcon label={busy ? "Applying" : "Apply"} />
                        {busy ? "Applying" : "Apply"}
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>
            )}
          </m.div>
        </AnimatePresence>
        <CodeOffers offers={offers} swap={code !== ""} busy={busy} onUse={(c) => void send(c)} />
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-pretty text-foreground">
            {error}
          </p>
        ) : null}
        <p role="status" className="sr-only">
          {said}
        </p>
      </div>
    </LazyMotion>
  );
}
