"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { FIELD, FIELD_LABEL, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { NAME_MAX, nameOk, tidyName } from "@/lib/api/account";
import { duration, ease } from "@/lib/motion";

import { goSignInAgain, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";


/**
 * The name on the account page. It reads as text with an Edit button, and only Edit opens the field (owner, 8 Dec
 * 2026: an open field with a Save that did nothing looked broken). Unchanged, Save just closes it. The first name is
 * given in the welcome (onboarding.tsx).
 */
export function DetailsForm({ name: start }: { name: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState(start);
  const [name, setName] = useState(start);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const [done, setDone] = useState(false);
  const [editing, setEditing] = useState(false);
  const nameId = useId();
  const nameErrorId = useId();
  const editRef = useRef<HTMLButtonElement>(null);
  const still = useReducedMotion();
  const wasEditing = useRef(editing);
  const here = "/account";

  // Closing the field puts the focus back on Edit, so a keyboard user carries on where they were.
  useEffect(() => {
    if (wasEditing.current && !editing) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const cancel = () => {
    setName(saved);
    setNameError("");
    setError("");
    setEditing(false);
  };

  const submit = async () => {
    const clean = tidyName(name);
    // A name, once there, cannot be emptied; it holds a letter, as the store API asks.
    if (!nameOk(clean)) {
      setNameError("Please write a name, so we know what to call you.");
      return;
    }
    setNameError("");
    if (clean === saved) return cancel();
    setPending(true);
    setError("");
    setDone(false);
    const res = await sendAccount("PATCH", "/api/account", { name: clean });
    setPending(false);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") return goSignInAgain(here);
      setError(res.message);
      return;
    }
    setSaved(clean);
    setName(clean);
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
      // The field opens on Edit, so it takes the focus then.
      autoFocus
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) cancel();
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
                <p className={saved ? "min-w-0 break-words text-base text-foreground" : "text-base text-muted-foreground"}>{saved || "No name yet"}</p>
                <button
                  ref={editRef}
                  type="button"
                  onClick={() => {
                    setDone(false);
                    setEditing(true);
                  }}
                  aria-label={saved ? "Edit your name" : "Add your name"}
                  className={`${TEXT_BUTTON} shrink-0`}
                >
                  <ButtonIcon label={saved ? "Edit" : "Add"} />
                  {saved ? "Edit" : "Add"}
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
