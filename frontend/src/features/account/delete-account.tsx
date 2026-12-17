"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useCallback, useId, useRef, useState } from "react";

import { FIELD, FIELD_LABEL, OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { duration, ease } from "@/lib/motion";

import { goSignInAgain, leaveForHome, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

/** Whether what was typed is the account's email (the store API checks it again, the same way). */
export function sameEmail(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase() && email.trim() !== "";
}

/**
 * Delete my account: closed until asked, then the shopper types the account's email to confirm (Google cannot prove
 * a fresh sign in, so the typed email is the check). Deleting ends every device and leaves the store signed out.
 */
export function DeleteAccount({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const still = useReducedMotion() ?? false;
  const fieldId = useId();
  const errorId = useId();
  const ready = sameEmail(typed, email);
  // After Keep my account, the keyboard focus goes back to the button that opened the question.
  const refocus = useRef(false);
  const trigger = useCallback((el: HTMLButtonElement | null) => {
    if (el && refocus.current) {
      refocus.current = false;
      el.focus();
    }
  }, []);

  const remove = async () => {
    if (!ready) {
      setError("Type the email exactly as it is shown above.");
      return;
    }
    setPending(true);
    setError("");
    const res = await sendAccount("DELETE", "/api/account", { email: typed.trim() });
    if (res.ok) {
      leaveForHome();
      return;
    }
    setPending(false);
    if (res.code === "SIGNED_OUT") return goSignInAgain("/account");
    setError(res.message);
  };

  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence mode="wait" initial={false}>
        {open ? (
          <m.form
            key="ask"
            noValidate
            initial={still ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: duration.fast } }}
            transition={{ duration: duration.base, ease }}
            onSubmit={(e) => {
              e.preventDefault();
              void remove();
            }}
            className="flex flex-col gap-4 sm:max-w-md"
          >
            <p className="text-sm text-pretty text-foreground">
              Your account, the lists you are on, your addresses and every device signed in are removed. Orders you placed are kept for our tax records, without your account. This cannot be undone. To confirm, type <span className="break-words text-ink">{email}</span>
            </p>
            <div className="flex flex-col gap-3">
              <label htmlFor={fieldId} className={FIELD_LABEL}>
                Account email
              </label>
              <input
                id={fieldId}
                name="confirm_email"
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                value={typed}
                maxLength={320}
                onChange={(e) => setTyped(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className={FIELD}
              />
            </div>
            {error ? (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <button type="submit" disabled={pending || !ready} aria-busy={pending} className={`${OUTLINE_BUTTON} sm:w-auto`}>
                <ButtonIcon label={pending ? "Deleting" : "Delete my account"} />
                {pending ? "Deleting" : "Delete my account"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  refocus.current = true;
                  setOpen(false);
                  setTyped("");
                  setError("");
                }}
                className={TEXT_BUTTON}
              >
                <ButtonIcon label="Keep my account" />
                Keep my account
              </button>
            </div>
          </m.form>
        ) : (
          <m.div key="closed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: duration.base, ease }} className="flex flex-col gap-3">
            <p className="text-sm text-pretty text-muted-foreground">Removes your account, your lists, your addresses and your devices. Your past visits stay, without your name. Orders you placed are kept for our tax records.</p>
            <button ref={trigger} type="button" onClick={() => setOpen(true)} className={`${TEXT_BUTTON} self-start`}>
              <ButtonIcon label="Delete my account" />
              Delete my account
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </LazyMotion>
  );
}
