"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState } from "react";

import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";

import { sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

/** The shortest password the store takes, the same as the store API. */
export const PASSWORD_MIN = 10;

/** A password field with Show and Hide, the same for setting a password and for signing in with one. */
export function PasswordField({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
  describedBy,
  autoFocus,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name="password"
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        maxLength={128}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className={`${FIELD} pr-12 v2:pr-12`}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 inline-flex w-12 items-center justify-center text-muted-foreground transition-colors duration-(--duration-base) hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
      >
        {shown ? <EyeOff aria-hidden className="size-4" strokeWidth={1.5} /> : <Eye aria-hidden className="size-4" strokeWidth={1.5} />}
      </button>
    </div>
  );
}

type Props = {
  /** Words on the button: Set a password, or Change password. */
  label: string;
  onDone: () => void;
  /** The browser has not proved the inbox lately: the page sends a code first. */
  onConfirmFirst: () => void;
  /** Not now, where setting one is only an offer. */
  onSkip?: () => void;
};

/**
 * Setting or changing the password. The rule is said before it is broken: at least ten characters, and a short
 * phrase works well. Every other device is signed out afterwards, and the page says so.
 */
export function PasswordForm({ label, onDone, onConfirmFirst, onSkip }: Props) {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();

  const submit = async () => {
    if (password.trim().length < PASSWORD_MIN) {
      setError(`Please use at least ${PASSWORD_MIN} characters.`);
      return;
    }
    setPending(true);
    setError("");
    const res = await sendAccount("POST", "/api/account/password", { password });
    setPending(false);
    if (res.ok) {
      setPassword("");
      onDone();
      return;
    }
    if (res.code === "CONFIRM_FIRST") return onConfirmFirst();
    setError(res.message);
  };

  return (
    <form
      method="post"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex w-full flex-col gap-4 text-left"
    >
      <div className="flex flex-col gap-3">
        <label htmlFor={fieldId} className={FIELD_LABEL}>
          New password
        </label>
        <PasswordField
          id={fieldId}
          value={password}
          onChange={(v) => {
            setPassword(v);
            setError("");
          }}
          autoComplete="new-password"
          autoFocus
          invalid={Boolean(error)}
          describedBy={error ? `${hintId} ${errorId}` : hintId}
        />
        <p id={hintId} className="text-sm text-muted-foreground">
          At least {PASSWORD_MIN} characters. A short phrase works well, like three words you will remember.
        </p>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
        <ButtonIcon label={pending ? "Saving" : label} />
        {pending ? "Saving" : label}
      </button>
      {onSkip ? (
        <button type="button" disabled={pending} onClick={onSkip} className={`${TEXT_BUTTON} self-center`}>
          <ButtonIcon label="Not now" />
          Not now
        </button>
      ) : null}
    </form>
  );
}
