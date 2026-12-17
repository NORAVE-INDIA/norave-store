"use client";

import { useState } from "react";

import { NOTE, SOLID_BUTTON, TEXT_BUTTON, V2_LABEL } from "@/components/shared/solid-button";
import type { Address } from "@/lib/api/checkout";

import { AddressText } from "./address-form";
import { ButtonIcon } from "@/components/shared/button-icon";

/**
 * A numbered step in the editorial setting of the reading pages: a short ink rule, the number and a spaced label. In
 * the new store its heading takes the focus when the step opens (`focusable`).
 */
export function Step({
  n,
  title,
  aside,
  focusable = false,
  tab = false,
  hidden = false,
  children,
}: {
  n: number;
  title: string;
  aside?: React.ReactNode;
  focusable?: boolean;
  /** Under the new store's step buttons: the button already names the step, so its heading is for screen readers only. */
  tab?: boolean;
  /** Out of sight but kept, so what is typed in it stays. */
  hidden?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section
      hidden={hidden}
      aria-labelledby={`step-${n}`}
      className={tab ? "grid gap-6" : "grid gap-6 border-t border-border pt-8"}
    >
      {/* As tall as a button on v2, so the heading never moves when Change appears beside a folded step. */}
      <div className={tab ? (aside ? "flex justify-end" : "contents") : "flex items-center justify-between gap-4 v2:min-h-11"}>
        <h2
          id={`step-${n}`}
          tabIndex={focusable ? -1 : undefined}
          className={
            tab
              ? "sr-only"
              : `tracking-label flex scroll-mt-32 items-center gap-3 text-xs uppercase text-muted-foreground focus:outline-none ${V2_LABEL}`
          }
        >
          <span aria-hidden className="h-px w-7 bg-ink" />
          <span className="tabular-nums text-foreground">{String(n).padStart(2, "0")}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * Asked before signing out from the checkout, so a stray tap never drops the shopper's session. Esc or Keep this email
 * puts things back; signing out leads to sign in and straight back here.
 */
export function NotYou({ email, onStay, onLeave }: { email: string; onStay: () => void; onLeave: () => Promise<void> }) {
  const [going, setGoing] = useState(false);
  return (
    <div
      role="group"
      aria-label="Sign out of this email"
      className={`flex flex-col gap-4 ${NOTE}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !going) onStay();
      }}
    >
      <p className="text-sm text-pretty text-foreground">
        Sign out of <span className="break-all">{email}</span> and continue with another email?
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <button
          type="button"
          autoFocus
          disabled={going}
          aria-busy={going}
          className={`${SOLID_BUTTON} sm:w-auto`}
          onClick={async () => {
            setGoing(true);
            await onLeave();
          }}
        >
          <ButtonIcon label={going ? "Signing out" : "Sign out"} />
          {going ? "Signing out" : "Sign out"}
        </button>
        <button type="button" disabled={going} className={TEXT_BUTTON} onClick={onStay}>
          <ButtonIcon label="Keep this email" />
          Keep this email
        </button>
      </div>
    </div>
  );
}

/** The saved addresses to choose from, each with Change, and a way to add a new one. */
export function AddressPicker({
  addresses,
  chosen,
  stateName,
  onChoose,
  onEdit,
}: {
  addresses: Address[];
  chosen: string;
  stateName: (code: string) => string;
  onChoose: (id: string) => void;
  onEdit: (id: "new" | string) => void;
}) {
  return (
    <>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Deliver to</legend>
        {addresses.map((a) => (
          <label
            key={a.id}
            className="flex cursor-pointer items-start gap-4 border border-border p-4 transition-colors duration-(--duration-base) has-checked:border-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring v2:rounded-inner"
          >
            <input
              type="radio"
              name="address"
              value={a.id}
              checked={chosen === a.id}
              onChange={() => onChoose(a.id)}
              className="mt-1 size-5 shrink-0 accent-foreground"
            />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <AddressText a={a} stateName={stateName(a.state_code)} />
              <button
                type="button"
                className={`${TEXT_BUTTON} self-start`}
                onClick={(e) => {
                  e.preventDefault();
                  onEdit(a.id);
                }}
              >
                <ButtonIcon label="Change" />
                Change
              </button>
            </span>
          </label>
        ))}
      </fieldset>
      <button type="button" className={`${TEXT_BUTTON} justify-self-start`} onClick={() => onEdit("new")}>
        <ButtonIcon label="Add a new address" />
        Add a new address
      </button>
    </>
  );
}
