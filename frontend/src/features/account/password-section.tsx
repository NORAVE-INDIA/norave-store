"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";

import { CodeForm } from "./code-form";
import { PasswordForm } from "./password-form";
import { goSignInAgain, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

type View = "rest" | "confirm" | "code" | "form" | "done";

/**
 * Your account's password: set one, or change it. A browser that has not proved the inbox in the last 15 minutes
 * gets a code at the account's own email first, so a forgotten open laptop cannot be used to take the account.
 * Setting it signs every other device out, and the page says so.
 */
export function PasswordSection({ email, hasPassword, canSet }: { email: string; hasPassword: boolean; canSet: boolean }) {
  const router = useRouter();
  const [view, setView] = useState<View>("rest");
  const [has, setHas] = useState(hasPassword);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const confirm = async (): Promise<{ ok: true } | { ok: false; message: string }> => {
    const res = await sendAccount("POST", "/api/account/password/confirm", {});
    if (!res.ok && res.code === "SIGNED_OUT") goSignInAgain("/account");
    return res.ok ? { ok: true } : { ok: false, message: res.message };
  };

  const sendConfirm = async () => {
    setPending(true);
    setError("");
    const res = await confirm();
    setPending(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setView("code");
  };

  const label = has ? "Change password" : "Set a password";

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-pretty text-muted-foreground">
        {has ? "You can sign in with your email and password, or with a code sent to your email." : "You sign in with a code sent to your email, or with Google. A password is optional."}
      </p>
      {view === "rest" ? (
        <button type="button" onClick={() => setView(canSet ? "form" : "confirm")} className={`${OUTLINE_BUTTON} sm:w-auto sm:self-start`}>
          <ButtonIcon label={label} />
          {label}
        </button>
      ) : null}
      {view === "confirm" ? (
        <div className="flex flex-col gap-3 sm:max-w-sm">
          <p className="text-sm text-pretty text-foreground">For your safety, we will email a code to {email} first.</p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <button type="button" disabled={pending} aria-busy={pending} onClick={() => void sendConfirm()} className={`${OUTLINE_BUTTON} sm:w-auto`}>
              <ButtonIcon label={pending ? "Sending" : "Email me a code"} />
              {pending ? "Sending" : "Email me a code"}
            </button>
            <button type="button" disabled={pending} onClick={() => setView("rest")} className={TEXT_BUTTON}>
              <ButtonIcon label="Not now" />
              Not now
            </button>
          </div>
        </div>
      ) : null}
      {view === "code" ? (
        <div className="sm:max-w-sm">
          <CodeForm email={email} resend={confirm} onDone={() => setView("form")} />
        </div>
      ) : null}
      {view === "form" ? (
        <div className="sm:max-w-sm">
          <PasswordForm
            label={label}
            onDone={() => {
              setHas(true);
              setView("done");
              // The devices list shows only this browser now.
              router.refresh();
            }}
            onConfirmFirst={() => setView("confirm")}
            onSkip={() => setView("rest")}
          />
        </div>
      ) : null}
      {view === "done" ? (
        <p role="status" className="text-sm text-pretty text-foreground">
          Your password is saved. For your safety, every other device was signed out.
        </p>
      ) : null}
    </div>
  );
}
