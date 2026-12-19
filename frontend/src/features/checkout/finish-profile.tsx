"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { ButtonIcon } from "@/components/shared/button-icon";
import { NOTE, TEXT_BUTTON } from "@/components/shared/solid-button";
import { useAccountMark } from "@/features/account/use-signed-in";
import { duration, ease } from "@/lib/motion";

/** The sign in that said Not now, kept on this device only, so the card stays away until the next sign in. */
const KEY = "norave.profile-later";

const listeners = new Set<() => void>();
function subscribe(changed: () => void) {
  listeners.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    listeners.delete(changed);
    window.removeEventListener("storage", changed);
  };
}
function readLater(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
function sayLater(mark: string) {
  try {
    window.localStorage.setItem(KEY, mark);
  } catch {
    // A private window or full storage: the card simply goes for now.
  }
  listeners.forEach((changed) => changed());
}

/**
 * On Order confirmed in the new store (U1): a new account checked out with its name alone, so the rest of the profile
 * (sizes, birthday, a picture) is offered here once, with a way to it and Not now. Drawn only after the page is in the
 * browser, so it never depends on the cached page; it enters and leaves with a short fade.
 */
export function FinishProfile() {
  const mark = useAccountMark();
  const later = useSyncExternalStore(subscribe, readLater, () => "");
  const still = useReducedMotion();
  const show = mark !== "" && later !== mark;
  return (
    <LazyMotion features={domAnimation}>
      <AnimatePresence initial={false}>
        {show ? (
          <m.aside
            key="finish"
            aria-labelledby="finish-profile"
            initial={{ opacity: 0, y: still ? 0 : 6 }}
            animate={{ opacity: 1, y: 0, transition: { duration: duration.base, ease } }}
            exit={{ opacity: 0, transition: { duration: duration.fast } }}
            className={`${NOTE} mt-8 flex max-w-xl flex-col gap-3`}
          >
            <h2 id="finish-profile" className="font-display text-lg text-foreground">
              Finish your profile
            </h2>
            <p className="text-sm text-pretty text-muted-foreground">Add your sizes, your birthday and a picture. It takes a minute, and your next piece is easier to choose.</p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <Link href="/account?tab=details#profile" className={TEXT_BUTTON}>
                <ButtonIcon label="Finish your profile" />
                Finish your profile
              </Link>
              <button type="button" onClick={() => sayLater(mark)} className={TEXT_BUTTON}>
                <ButtonIcon label="Not now" />
                Not now
              </button>
            </div>
          </m.aside>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
