"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useId, useState } from "react";

import { FIELD, FIELD_LABEL, OUTLINE_BUTTON, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { duration, ease } from "@/lib/motion";

import { CodeForm, type CodeDone } from "./code-form";
import { PasswordField, PasswordForm } from "./password-form";
import { leaveSignIn, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

type Step = "email" | "password" | "code" | "offer";

/** Where a finished sign in goes: a new account sees the welcome first, then the page it came from. */
function afterSignIn(done: CodeDone) {
  if (done.isNew) {
    leaveSignIn(done.next === "/" ? "/account/welcome" : `/account/welcome?next=${encodeURIComponent(done.next)}`);
    return;
  }
  leaveSignIn(done.next);
}

/**
 * Sign in or sign up with an email. One flow for every email, account or not, so the page never says whether one
 * exists:
 * 1. the email;
 * 2. a password, or "Email me a code instead" (an empty password sends a code too);
 * 3. the six digit code;
 * 4. for an account with no password, "Set a password for next time?" (Not now goes straight on).
 * A new account goes to the welcome after the code. `before` (Continue with Google and the "or" line) shows only on the
 * first step: once the shopper chose email, it would only distract.
 */
export function EmailSignIn({ next, lead, before }: { next: string; lead: boolean; before?: React.ReactNode }) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<CodeDone | null>(null);
  const still = useReducedMotion() ?? false;
  const emailId = useId();
  const passwordId = useId();
  const errorId = useId();

  const sendCode = async (): Promise<{ ok: true } | { ok: false; message: string }> => {
    const res = await sendAccount("POST", "/api/account/email/start", { email: email.trim(), next });
    return res.ok ? { ok: true } : { ok: false, message: res.message };
  };

  const toCode = async () => {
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
            const v = email.trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
              setError("Please check the email address.");
              return;
            }
            setError("");
            setStep("password");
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
              autoComplete="username email"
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
          <button type="submit" className={lead ? SOLID_BUTTON : OUTLINE_BUTTON}>
            <ButtonIcon label="Continue with email" />
            Continue with email
          </button>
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
            <button type="button" onClick={() => setStep("email")} className={TEXT_BUTTON}>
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
            setError("");
            setStep("email");
          }}
          onDone={(d) => {
            if (!d.isNew && !d.hasPassword) {
              setDone(d);
              setStep("offer");
              return;
            }
            afterSignIn(d);
          }}
        />
      ) : done ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 text-center">
            <p className="font-display text-2xl text-ink">You already have a NORAVÉ account</p>
            <p className="text-sm text-pretty text-muted-foreground">You are signed in. Set a password for next time, and you can sign in without waiting for a code.</p>
          </div>
          <PasswordForm label="Set a password" onDone={() => afterSignIn(done)} onConfirmFirst={() => afterSignIn(done)} onSkip={() => afterSignIn(done)} />
        </div>
      ) : null}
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
