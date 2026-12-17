"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";

import { OUTLINE_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";

import { goSignInAgain, leaveForHome, sendAccount } from "./send";
import { ButtonIcon } from "@/components/shared/button-icon";

/** A device signed in to the account, with its days already written in words by the server. */
export type DeviceLine = { id: string; name: string; since: string; lastUsed: string; current: boolean };

/** This browser, when the list of devices could not be read. */
const THIS: DeviceLine = { id: "this", name: "", since: "", lastUsed: "", current: true };

/**
 * The devices signed in now: this one first, each with Sign out, and Sign out everywhere under them, which asks once
 * in the page (never a browser pop up) before ending every session.
 */
export function DevicesList({ devices: start }: { devices: DeviceLine[] }) {
  const router = useRouter();
  const [devices, setDevices] = useState(start);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  // The keyboard focus follows the question: onto it when it opens, back to Sign out everywhere when it closes.
  const refocus = useRef(false);
  const focusOnMount = useCallback((el: HTMLElement | null) => {
    if (el && refocus.current) {
      refocus.current = false;
      el.focus();
    }
  }, []);
  const ask = (open: boolean) => {
    refocus.current = true;
    setAsking(open);
  };

  const signOut = async (device: DeviceLine | "everywhere") => {
    const key = device === "everywhere" ? "everywhere" : device.id;
    setBusy(key);
    setError("");
    const body = device === "everywhere" ? { everywhere: true } : device.current ? {} : { device: device.id };
    const res = await sendAccount("POST", "/api/account/sign-out", body);
    // Signing this browser out always forgets it here, even when the store did not answer. Everywhere leaves only
    // once the store has ended every session, so a failure can be tried again.
    if (device !== "everywhere" && device.current) return leaveForHome();
    if (device === "everywhere" && res.ok) return leaveForHome();
    setBusy(null);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") return goSignInAgain("/account");
      setError(res.message);
      return;
    }
    if (device === "everywhere") return;
    setDevices((list) => list.filter((d) => d.id !== device.id));
    router.refresh();
  };

  const others = devices.filter((d) => !d.current).length;

  return (
    <div className="flex flex-col gap-6">
      {devices.length === 0 ? (
        // The list could not be read just now: this browser can still sign out.
        <button type="button" disabled={busy !== null} aria-busy={busy === THIS.id} onClick={() => void signOut(THIS)} className={`${OUTLINE_BUTTON} sm:w-auto sm:self-start`}>
          <ButtonIcon label={busy === THIS.id ? "Signing out" : "Sign out"} />
          {busy === THIS.id ? "Signing out" : "Sign out"}
        </button>
      ) : null}
      <ul className="flex flex-col divide-y divide-border border-y border-border empty:hidden">
        {devices.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-4">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="flex flex-wrap items-baseline gap-x-3 text-base text-foreground">
                {d.name}
                {d.current ? <span className="tracking-label text-[0.65rem] uppercase text-muted-foreground">This device</span> : null}
              </p>
              <p className="text-sm text-muted-foreground">
                {d.since ? `Since ${d.since}` : null}
                {d.since && d.lastUsed && d.lastUsed !== d.since ? `, last used ${d.lastUsed}` : null}
              </p>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              aria-busy={busy === d.id}
              aria-label={d.current ? "Sign out of this device" : `Sign out of ${d.name}`}
              onClick={() => void signOut(d)}
              className={TEXT_BUTTON}
            >
              <ButtonIcon label={busy === d.id ? "Signing out" : "Sign out"} />
              {busy === d.id ? "Signing out" : "Sign out"}
            </button>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {others > 0 ? (
        asking ? (
          <div role="group" aria-label="Sign out everywhere" className="flex flex-col gap-3 sm:max-w-sm">
            <p ref={focusOnMount} tabIndex={-1} className="text-sm text-pretty text-foreground outline-none">Sign out of every device, this one too? You can sign in again at any time.</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <button type="button" disabled={busy !== null} aria-busy={busy === "everywhere"} onClick={() => void signOut("everywhere")} className={`${OUTLINE_BUTTON} sm:w-auto`}>
                <ButtonIcon label={busy === "everywhere" ? "Signing out" : "Yes, sign out everywhere"} />
                {busy === "everywhere" ? "Signing out" : "Yes, sign out everywhere"}
              </button>
              <button type="button" disabled={busy !== null} onClick={() => ask(false)} className={TEXT_BUTTON}>
                <ButtonIcon label="Keep me signed in" />
                Keep me signed in
              </button>
            </div>
          </div>
        ) : (
          <button ref={focusOnMount} type="button" disabled={busy !== null} onClick={() => ask(true)} className={`${OUTLINE_BUTTON} sm:w-auto sm:self-start`}>
            <ButtonIcon label="Sign out everywhere" />
            Sign out everywhere
          </button>
        )
      ) : null}
    </div>
  );
}
