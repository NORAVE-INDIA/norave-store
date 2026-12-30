"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useId, useState, useSyncExternalStore } from "react";

import { FIELD, FIELD_LABEL, OUTLINE_BUTTON, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { duration, ease } from "@/lib/motion";

import { CodeForm } from "./code-form";
import { PasswordField, PasswordForm } from "./password-form";
import { leaveSignIn, sendAccount } from "./send";
import { keepSent, readSent, useSignInPath } from "./sign-in-path";
import { ButtonIcon } from "@/components/shared/button-icon";

type Step = "email" | "password" | "code" | "offer";

const noChange = () => () => {};

/**
 * Sign in or sign up with an email. One flow for every email, account or not, so the page never says whether one
 * exists:
 * 1. the email, with "Email me a code" as the way on for everyone (G4: most shoppers have no password);
 * 2. "Use my password instead", for those who set one (an empty password sends a code too);
 * 3. the six digit code;
 * 4. for an account with no password, "Set a password for next time?" (Not now goes straight on).
 * A new account goes to the welcome after the code. `before` (Continue with Google and the "or" line) shows only on the
 * first step: once the shopper chose email, it would only distract.
 */
export function EmailSignIn({ next, lead, before }: { next: string; lead: boolean; before?: React.ReactNode }) {
  // A code sent a moment ago can still be typed after the page loads again (a phone does that while the shopper reads
  // their mail), so that is where the page opens until the shopper picks a step or types an email themselves.
  const kept = useSyncExternalStore(noChange, readSent, () => "");
  const [picked, setStep] = useState<Step | null>(null);
  const [typed, setEmail] = useState<string | null>(null);
  const step = picked ?? (kept ? "code" : "email");
  const email = typed ?? kept;
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const still = useReducedMotion() ?? false;
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();
  useSignInPath(next, step === "offer");

  const onward = () => leaveSignIn(next);

  const sendCode = async (): Promise<{ ok: true } | { ok: false; message: string }> => {
    const res = await sendAccount("POST", "/api/account/email/start", { email: email.trim(), next });
    if (!res.ok) return { ok: false, message: res.message };
    keepSent(email.trim());
    return { ok: true };
  };

  /** Whether what is typed reads as an email; says so when it does not. */
  const emailOk = () => {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return true;
    setError("Please check the email address.");
    return false;
  };

  const toCode = async () => {
    if (pending) return;
    setPending(true);
    setError("");
    const res = await sendCode();
    setPending(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setPassword("");
    setStep("code");
  };

  const signInWithPassword = async () => {
    if (!password) return void toCode();
    setPending(true);
    setError("");
    const res = await sendAccount("POST", "/api/account/password/sign-in", { email: email.trim(), password, next });
    setPending(false);
    if (res.ok) return leaveSignIn(next);
    setError(res.message);
  };

  const view = (
    <m.div
      key={step}
      initial={still ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: duration.fast } }}
      transition={{ duration: duration.base, ease }}
      className="flex w-full flex-col gap-4 text-left"
    >
      {step === "email" ? (
        <form
          method="post"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (emailOk()) void toCode();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-3">
            <label htmlFor={emailId} className={FIELD_LABEL}>
              Email
            </label>
            <input
              id={emailId}
              name="email"
              type="email"
              inputMode="email"
              // One hint only: "username email" together is not valid, and Safari then offers no email at all.
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError("");
              }}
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
          <button type="submit" disabled={pending} aria-busy={pending} className={lead ? SOLID_BUTTON : OUTLINE_BUTTON}>
            <ButtonIcon label={pending ? "Sending" : "Email me a code"} />
            {pending ? "Sending" : "Email me a code"}
          </button>
          <div className="flex flex-col items-center gap-1 text-center">
            <p className="text-xs text-balance text-muted-foreground">The code signs you in, or makes your account if you are new.</p>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!emailOk()) return;
                setError("");
                setStep("password");
              }}
              className={TEXT_BUTTON}
            >
              <ButtonIcon label="Use my password instead" />
              Use my password instead
            </button>
          </div>
        </form>
      ) : step === "password" ? (
        <form
          method="post"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void signInWithPassword();
          }}
          className="flex flex-col gap-4"
        >
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm text-muted-foreground">
            <span className="break-words text-foreground">{email.trim()}</span>
            <button
              type="button"
              onClick={() => {
                setError("");
                setStep("email");
              }}
              className={TEXT_BUTTON}
            >
              <ButtonIcon label="Change" />
              Change
            </button>
          </p>
          {/* The email again, out of sight, so a password manager files the password under it. */}
          <input type="email" name="email" autoComplete="username" value={email.trim()} readOnly hidden />
          <div className="flex flex-col gap-3">
            <label htmlFor={passwordId} className={FIELD_LABEL}>
              Password
            </label>
            <PasswordField
              id={passwordId}
              value={password}
              onChange={(v) => {
                setPassword(v);
                setError("");
              }}
              autoComplete="current-password"
              autoFocus
              invalid={Boolean(error)}
              describedBy={error ? errorId : undefined}
            />
          </div>
          {error ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
            <ButtonIcon label={pending ? "Signing in" : "Sign in"} />
            {pending ? "Signing in" : "Sign in"}
          </button>
          <button type="button" disabled={pending} onClick={() => void toCode()} className={OUTLINE_BUTTON}>
            <ButtonIcon label="Email me a code instead" />
            Email me a code instead
          </button>
          <p className="text-xs text-pretty text-muted-foreground">New here, or never set a password? Choose the code. It signs you in, or makes your account.</p>
        </form>
      ) : step === "code" ? (
        <CodeForm
          email={email.trim()}
          resend={sendCode}
          onOtherEmail={() => {
            setEmail(email);
            keepSent("");
            setError("");
            setStep("email");
          }}
          onDone={(d) => {
            keepSent("");
            if (!d.isNew && !d.hasPassword) {
              setStep("offer");
              return;
            }
            // A new account sees the welcome first, then the page this sign in was for.
            leaveSignIn(!d.isNew ? next : next === "/" ? "/account/welcome" : `/account/welcome?next=${encodeURIComponent(next)}`);
          }}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 text-center">
            <p className="font-display text-2xl text-ink">You already have a NORAVÉ account</p>
            <p className="text-sm text-pretty text-muted-foreground">You are signed in. Set a password for next time, and you can sign in without waiting for a code.</p>
          </div>
          <PasswordForm label="Set a password" onDone={onward} onConfirmFirst={onward} onSkip={onward} />
        </div>
      )}
    </m.div>
  );

  return (
    <>
      {step === "email" ? before : null}
      <LazyMotion features={domAnimation}>
        <AnimatePresence mode="wait" initial={false}>
          {view}
        </AnimatePresence>
      </LazyMotion>
    </>
  );
}
