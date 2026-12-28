"use client";

import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";

import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";

import { type SendResult, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

/** How a code sign in ended: where to go, whether the account is new, and whether it has a password. */
export type CodeDone = { next: string; isNew: boolean; hasPassword: boolean };

const doneSchema = z.object({ next: z.string(), is_new: z.boolean(), has_password: z.boolean() });

/** Seconds before Send a new code works, so a slow email is not chased with three more. */
const RESEND_AFTER = 30;

type Props = {
  /** The address the code went to, shown so the shopper knows which inbox to open. */
  email: string;
  /** Sends another code (the page knows whether it is a sign in or a confirm). */
  resend: () => Promise<{ ok: true } | { ok: false; message: string }>;
  onDone?: (done: CodeDone) => void;
  /** Checks the code somewhere else than sign in (a share link, Phase 17b); onChecked follows when it passes. */
  checkWith?: (code: string) => Promise<SendResult>;
  onChecked?: () => void;
  /** Back to typing another email; left out where the email cannot change (the account page). */
  onOtherEmail?: () => void;
  /** Seconds before Send a new code works (tests use a shorter wait). */
  resendAfter?: number;
};

/**
 * The six digit code: one field the phone can fill from the email (one-time-code), checked as soon as six digits are
 * in. A wrong code can be tried again; a code that ran out offers a new one.
 */
export function CodeForm({ email, resend, onDone, onOtherEmail, resendAfter = RESEND_AFTER, checkWith, onChecked }: Props) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(resendAfter);
  const fieldId = useId();
  const errorId = useId();
  const busy = useRef(false);
  /** What the field holds now, for a code corrected while an earlier one is still being checked. */
  const latest = useRef("");

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const check = async (value: string) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    setNotice("");
    const res = checkWith ? await checkWith(value) : await sendAccount("POST", "/api/account/email/finish", { code: value });
    busy.current = false;
    setPending(false);
    if (!res.ok) {
      if (latest.current.length === 6 && latest.current !== value) return void check(latest.current);
      setError(res.message);
      return;
    }
    if (checkWith) {
      onChecked?.();
      return;
    }
    const done = doneSchema.safeParse(res.body);
    if (!done.success) {
      setError("Something went wrong on our side. Please try again.");
      return;
    }
    onDone?.({ next: done.data.next, isNew: done.data.is_new, hasPassword: done.data.has_password });
  };

  const again = async () => {
    setError("");
    setNotice("");
    setCode("");
    latest.current = "";
    const res = await resend();
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setWait(resendAfter);
    setNotice("A new code is on its way. The earlier one no longer works.");
  };

  return (
    <form
      method="post"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void check(code);
      }}
      className="flex w-full flex-col gap-4 text-left"
    >
      <p className="text-sm text-pretty text-muted-foreground">
        We sent a six digit code to <span className="break-words text-foreground">{email}</span>. It works once, for ten minutes.
      </p>
      <div className="flex flex-col gap-3">
        <label htmlFor={fieldId} className={FIELD_LABEL}>
          Code
        </label>
        <input
          id={fieldId}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          autoFocus
          value={code}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v);
            latest.current = v;
            setError("");
            if (v.length === 6) void check(v);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`${FIELD} text-center text-xl tracking-[0.5em] tabular-nums`}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {notice}
      </p>
      <button type="submit" disabled={pending || code.length !== 6} aria-busy={pending} className={SOLID_BUTTON}>
        <ButtonIcon label={pending ? "Checking" : "Continue"} />
        {pending ? "Checking" : "Continue"}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <button type="button" disabled={wait > 0 || pending} onClick={() => void again()} className={TEXT_BUTTON}>
          <ButtonIcon label={wait > 0 ? `Send a new code in ${wait} ${wait === 1 ? "second" : "seconds"}` : "Send a new code"} />
          {wait > 0 ? `Send a new code in ${wait} ${wait === 1 ? "second" : "seconds"}` : "Send a new code"}
        </button>
        {onOtherEmail ? (
          <button type="button" disabled={pending} onClick={onOtherEmail} className={TEXT_BUTTON}>
            <ButtonIcon label="Use another email" />
            Use another email
          </button>
        ) : null}
      </div>
    </form>
  );
}
