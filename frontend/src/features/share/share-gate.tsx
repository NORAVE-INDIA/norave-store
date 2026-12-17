"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { FIELD, FIELD_LABEL, SOLID_BUTTON } from "@/components/shared/solid-button";
import { CodeForm } from "@/features/account/code-form";
import { sendAccount } from "@/features/account/send";
import { ButtonIcon } from "@/components/shared/button-icon";

/**
 * The way into a share link (Phase 17b). With a gate: the email, then the six digit code sent to it (the sign in code
 * form). Without: the link opens at once. Either way the page is drawn again with the pieces once it is open.
 */
export function ShareGate({ shareKey, gate }: { shareKey: string; gate: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const emailId = useId();
  const errorId = useId();
  const base = `/api/share/${shareKey}` as const;

  // No gate: open straight away, once.
  const opened = useRef(false);
  useEffect(() => {
    if (gate || opened.current) return;
    opened.current = true;
    void sendAccount("POST", `${base}/open`, { code: "" }).then((res) => (res.ok ? router.refresh() : setError(res.message)));
  }, [gate, base, router]);

  const send = async (to: string) => {
    const res = await sendAccount("POST", `${base}/code`, { email: to });
    return res.ok ? ({ ok: true } as const) : ({ ok: false, message: res.message } as const);
  };

  if (!gate) {
    return error ? (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    ) : (
      <p role="status" className="text-sm text-muted-foreground">
        Opening.
      </p>
    );
  }

  if (sentTo) {
    return (
      <CodeForm
        email={sentTo}
        resend={() => send(sentTo)}
        checkWith={(code) => sendAccount("POST", `${base}/open`, { code })}
        onChecked={() => router.refresh()}
        onOtherEmail={() => {
          setSentTo("");
          setError("");
        }}
      />
    );
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy.current) return;
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
          setError("Please check the email address.");
          return;
        }
        busy.current = true;
        setPending(true);
        const res = await send(email.trim());
        busy.current = false;
        setPending(false);
        if (!res.ok) {
          setError(res.message);
          return;
        }
        setSentTo(email.trim());
      }}
      className="flex w-full flex-col gap-4 text-left"
    >
      <p className="text-sm text-pretty text-muted-foreground">To see the pieces, type your email. We will send you a six digit code.</p>
      <div className="flex flex-col gap-3">
        <label htmlFor={emailId} className={FIELD_LABEL}>
          Email
        </label>
        <input
          id={emailId}
          name="email"
          type="email"
          inputMode="email"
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
      <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
        <ButtonIcon label={pending ? "Sending" : "Send me a code"} />
        {pending ? "Sending" : "Send me a code"}
      </button>
    </form>
  );
}
