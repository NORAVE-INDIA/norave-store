"use client";

import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ButtonIcon } from "@/components/shared/button-icon";
import { SOLID_BUTTON } from "@/components/shared/solid-button";
import type { Shopper } from "@/lib/api/account";
import { duration, ease } from "@/lib/motion";

import { AboutFields, type AboutValues, cleanAbout } from "./about-fields";
import { PicturePicker } from "./picture-picker";
import { goSignInAgain, sendAccount } from "./send";

const same = (a: AboutValues, b: AboutValues) => JSON.stringify(cleanAbout(a)) === JSON.stringify(cleanAbout(b));

/**
 * Your picture and About you on the account page (onboarding O2 and O3): the same picker and answers as the welcome.
 * A picture is kept the moment it is tapped; the answers are kept with Save, which shows only once something changed.
 */
export function ProfileSection({ me, mark }: { me: Shopper; mark: string }) {
  const router = useRouter();
  const still = useReducedMotion();
  const [saved, setSaved] = useState<AboutValues>(() => cleanAbout(me.profile));
  const [about, setAbout] = useState<AboutValues>(() => cleanAbout(me.profile));
  const [pending, setPending] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const changed = !same(about, saved);

  const save = async () => {
    setPending(true);
    setSaid(null);
    const clean = cleanAbout(about);
    const res = await sendAccount("PUT", "/api/account/about", clean);
    setPending(false);
    if (!res.ok) {
      if (res.code === "SIGNED_OUT") return goSignInAgain("/account");
      return setSaid({ text: res.message, bad: true });
    }
    setSaved(clean);
    setAbout(clean);
    setSaid({ text: "Saved.", bad: false });
  };

  return (
    <LazyMotion features={domAnimation}>
      <div className="flex flex-col gap-10">
        {/* The page's own picture at the top is drawn on the server, so it is read again after a new choice. */}
        <PicturePicker me={me} mark={mark} name={me.name || me.email} here="/account" onSaved={() => router.refresh()} />
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (changed && !pending) void save();
          }}
          className="flex flex-col gap-6"
        >
          <p className="text-sm text-pretty text-muted-foreground">
            All optional. It helps us suggest the right pieces and send a note on your birthday. It is never shown to anyone.
          </p>
          <AboutFields
            value={about}
            onChange={(v) => {
              setAbout(v);
              setSaid(null);
            }}
            disabled={pending}
          />
          <AnimatePresence initial={false}>
            {changed ? (
              <m.div
                key="save"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1, transition: { duration: still ? 0 : duration.base, ease } }}
                exit={{ height: 0, opacity: 0, transition: { duration: still ? 0 : duration.fast } }}
                // The side room keeps the button's focus ring from being cut while it unfolds.
                className="-mx-1 overflow-hidden px-1"
              >
                <div className="pb-1 sm:max-w-xs">
                  <button type="submit" disabled={pending} aria-busy={pending} className={`${SOLID_BUTTON} w-full`}>
                    <ButtonIcon label={pending ? "Saving" : "Save"} />
                    {pending ? "Saving" : "Save"}
                  </button>
                </div>
              </m.div>
            ) : null}
          </AnimatePresence>
          <p role="status" aria-live="polite" className={said?.bad ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {said?.text ?? ""}
          </p>
        </form>
      </div>
    </LazyMotion>
  );
}
