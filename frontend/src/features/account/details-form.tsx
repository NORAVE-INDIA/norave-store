"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { BatchEmailsBox } from "@/components/shared/batch-emails-box";
import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { duration, ease } from "@/lib/motion";

import { goSignInAgain, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

type Props = {
  name: string;
  batchEmails: boolean;
  /**
   * The welcome after the first sign in (Continue, then back to the page the shopper came from) or the account page
   * (Save, and the page stays).
   */
  mode: { kind: "welcome"; next: string } | { kind: "account" };
};

const BOX_LABEL = "Email me when a new batch opens";
const BOX_HINT = "Only about new batches, never anything else. You can turn it off in your account at any time.";

/** The longest name the store keeps, the same as the store API. */
const NAME_MAX = 80;

/**
 * The name on the account and the batch emails choice. Only what changed is sent; a welcome with nothing changed just
 * goes on. The box is never ticked for the shopper: emails about new batches only go to people who tick it. On the
 * account page the name reads as text with an Edit button, and only Edit opens the field (owner, 8 Dec 2026: an open
 * field with a Save that did nothing looked broken).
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
  const welcome = mode.kind === "welcome";
  const [editing, setEditing] = useState(welcome);
  const nameId = useId();
  const nameErrorId = useId();
  const editRef = useRef<HTMLButtonElement>(null);
  const still = useReducedMotion();
  const wasEditing = useRef(editing);
  const here = welcome ? "/account/welcome" : "/account";

  // Closing the field puts the focus back on Edit, so a keyboard user carries on where they were.
  useEffect(() => {
    if (wasEditing.current && !editing) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const cancel = () => {
    setName(saved.name);
    setNameError("");
    setError("");
    setEditing(false);
  };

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
    const change: { name?: string; batch_emails?: boolean; place?: string; words?: string } = {};
    if (clean && clean !== saved.name) change.name = clean;
    if (batch !== saved.batch) Object.assign(change, { batch_emails: batch, place: "welcome", words: `${BOX_LABEL}. ${BOX_HINT}` });
    if (!change.name && change.batch_emails === undefined) {
      if (welcome) goOn();
      else cancel();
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
    setEditing(false);
    setDone(true);
    // The header and other server parts read the account again.
    router.refresh();
  };

  const nameField = (
    <input
      id={nameId}
      name="name"
      type="text"
      autoComplete="name"
      value={name}
      maxLength={NAME_MAX}
      // The field opens on Edit, so it takes the focus then; the welcome page leaves it to the shopper.
      autoFocus={!welcome}
      onKeyDown={(e) => {
        if (!welcome && e.key === "Escape" && !pending) cancel();
      }}
      onChange={(e) => {
        setName(e.target.value);
        setNameError("");
        setDone(false);
      }}
      aria-invalid={nameError ? true : undefined}
      aria-describedby={nameError ? nameErrorId : undefined}
      className={FIELD}
    />
  );
  const nameProblem = nameError ? (
    <p id={nameErrorId} role="alert" className="text-sm text-destructive">
      {nameError}
    </p>
  ) : null;

  if (!welcome) {
    // The name and its field trade places in one spot; Save and Cancel unfold below, so nothing under them jumps.
    const swap = {
      initial: still ? { opacity: 0 } : { opacity: 0, y: 4 },
      animate: { opacity: 1, y: 0 },
      exit: { opacity: 0, transition: { duration: duration.fast } },
      transition: { duration: duration.base, ease },
    };
    return (
      <LazyMotion features={domAnimation}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="flex flex-col"
        >
          {editing ? (
            <label htmlFor={nameId} className={FIELD_LABEL}>
              Your name
            </label>
          ) : (
            <p className={FIELD_LABEL}>Your name</p>
          )}
          <div className="mt-3 grid">
            <AnimatePresence initial={false}>
              {editing ? (
                <m.div key="field" className="[grid-area:1/1]" {...swap}>
                  {nameField}
                </m.div>
              ) : (
                <m.div key="name" className="flex min-h-12 items-center justify-between gap-4 [grid-area:1/1]" {...swap}>
                  <p className={saved.name ? "min-w-0 break-words text-base text-foreground" : "text-base text-muted-foreground"}>{saved.name || "No name yet"}</p>
                  <button
                    ref={editRef}
                    type="button"
                    onClick={() => {
                      setDone(false);
                      setEditing(true);
                    }}
                    aria-label={saved.name ? "Edit your name" : "Add your name"}
                    className={`${TEXT_BUTTON} shrink-0`}
                  >
                    <ButtonIcon label={saved.name ? "Edit" : "Add"} />
                    {saved.name ? "Edit" : "Add"}
                  </button>
                </m.div>
              )}
            </AnimatePresence>
          </div>
          {nameProblem ? <div className="mt-3">{nameProblem}</div> : null}
          {error ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AnimatePresence initial={false}>
            {editing ? (
              <m.div
                key="actions"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: still ? 0 : duration.base, ease }}
                // The side room keeps the buttons' focus ring from being cut while it unfolds.
                className="-mx-1 overflow-hidden px-1"
              >
                <div className="flex flex-col gap-2 pt-6 pb-1 sm:max-w-xs">
                  <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
                    <ButtonIcon label={pending ? "Saving" : "Save"} />
                    {pending ? "Saving" : "Save"}
                  </button>
                  <button type="button" onClick={cancel} disabled={pending} className={`${TEXT_BUTTON} self-center`}>
                    <ButtonIcon label="Cancel" />
                    Cancel
                  </button>
                </div>
              </m.div>
            ) : null}
          </AnimatePresence>
          {/* The new name on the line is the answer on screen; a screen reader still hears it was kept. */}
          <p role="status" className="sr-only">
            {done ? "Saved." : ""}
          </p>
        </form>
      </LazyMotion>
    );
  }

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
        {nameField}
        {nameProblem}
      </div>
      <BatchEmailsBox
        checked={batch}
        onChange={(on) => {
          setBatch(on);
          setDone(false);
        }}
        label={BOX_LABEL}
        hint={BOX_HINT}
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:max-w-xs">
        <button type="submit" disabled={pending} aria-busy={pending} className={SOLID_BUTTON}>
          <ButtonIcon label={pending ? "Saving" : "Continue"} />
          {pending ? "Saving" : "Continue"}
        </button>
        {error ? (
          <button type="button" onClick={goOn} className={TEXT_BUTTON}>
            <ButtonIcon label="Skip for now" />
            Skip for now
          </button>
        ) : null}
      </div>
    </form>
  );
}
