"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";

import { goSignInAgain, sendAccount } from "./send";

type Props = {
  name: string;
  batchEmails: boolean;
  /**
   * The welcome after the first sign in (Continue, then back to the page the shopper came from) or the account page
   * (Save, and the page stays).
   */
  mode: { kind: "welcome"; next: string } | { kind: "account" };
};

/** The longest name the store keeps, the same as the store API. */
const NAME_MAX = 80;

/**
 * The name on the account and the batch emails choice. Only what changed is sent; a welcome with nothing changed just
 * goes on. The box is never ticked for the shopper: emails about new batches only go to people who tick it.
 */
export function DetailsForm({ name: start, batchEmails: startBatch, mode }: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState({ name: start, batch: startBatch });
  const [name, setName] = useState(start);
  const [batch, setBatch] = useState(startBatch);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const [done, setDone] = useState(false);
  const nameId = useId();
  const nameErrorId = useId();
  const boxId = useId();
  const welcome = mode.kind === "welcome";
  const here = welcome ? "/account/welcome" : "/account";

  const goOn = () => {
    if (mode.kind === "welcome") router.replace(mode.next);
  };

  const submit = async () => {
    const clean = name.trim().replace(/\s+/g, " ");
    // On the welcome a name is optional (someone who signed up by email code has none yet); on the account page a
    // name, once there, cannot be emptied.
    if (!clean && !(welcome && !saved.name)) {
      setNameError("Please write a name, so we know what to call you.");
      return;
    }
    setNameError("");
    const change: { name?: string; batch_emails?: boolean } = {};
    if (clean && clean !== saved.name) change.name = clean;
    if (batch !== saved.batch) change.batch_emails = batch;
    if (!change.name && change.batch_emails === undefined) {
      if (welcome) goOn();
      else setDone(true);
      return;
    }
    setPending(true);
    setError("");
    setDone(false);
    const res = await sendAccount("PATCH", "/api/account", change);
    setPending(false);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") return goSignInAgain(here);
      setError(res.message);
      return;
    }
    setSaved({ name: clean, batch });
    setName(clean);
    if (welcome) return goOn();
    setDone(true);
    // The header and other server parts read the account again.
    router.refresh();
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-3">
        <label htmlFor={nameId} className={FIELD_LABEL}>
          Your name
        </label>
        <input
          id={nameId}
          name="name"
          type="text"
          autoComplete="name"
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => {
            setName(e.target.value);
            setNameError("");
            setDone(false);
          }}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? nameErrorId : undefined}
          className={FIELD}
        />
        {nameError ? (
          <p id={nameErrorId} role="alert" className="text-sm text-destructive">
            {nameError}
          </p>
        ) : null}
      </div>
      <div className="flex items-start gap-3">
        <input
          id={boxId}
          name="batch_emails"
          type="checkbox"
          checked={batch}
          onChange={(e) => {
            setBatch(e.target.checked);
            setDone(false);
          }}
          className="mt-0.5 size-5 shrink-0 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
        <label htmlFor={boxId} className="flex flex-col gap-1 text-base text-foreground">
          Email me when a new batch opens
          <span className="text-sm text-pretty text-muted-foreground">Only about new batches, never anything else. You can turn it off here at any time.</span>
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:max-w-xs">
        <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
          {pending ? "Saving" : welcome ? "Continue" : "Save"}
        </button>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {done ? "Saved." : ""}
        </p>
        {welcome && error ? (
          <button type="button" onClick={goOn} className={TEXT_BUTTON}>
            Skip for now
          </button>
        ) : null}
      </div>
    </form>
  );
}
