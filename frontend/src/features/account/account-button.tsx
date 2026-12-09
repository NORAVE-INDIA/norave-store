"use client";

import { UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { safeNext } from "@/lib/api/account";
import { cn } from "@/lib/utils";

import { Avatar } from "./avatar";
import { useAccountMark, useSignedIn } from "./use-signed-in";

/**
 * Remembers for this visit that this sign in has no photo, so each page does not ask again. Kept against the sign
 * in's mark, so the next sign in (another person on a shared device) asks afresh.
 */
const NO_PHOTO = "nv-no-photo";
function noPhotoFor(mark: string): boolean {
  try {
    return mark !== "" && sessionStorage.getItem(NO_PHOTO) === mark;
  } catch {
    return false;
  }
}
function rememberNoPhoto(mark: string) {
  try {
    sessionStorage.setItem(NO_PHOTO, mark);
  } catch {
    // Private windows may refuse; the photo is simply asked for again.
  }
}

const ICON_BUTTON = "relative inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Where Sign in leads: the sign in page, coming back to this page afterwards. */
export function signInHref(pathname: string): string {
  const next = safeNext(pathname);
  return next === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(next)}`;
}

/**
 * The account in the top bar: Your account when signed in, Sign in when sign in is open, nothing otherwise (Mission
 * Control has not saved Google's keys yet). Never a wall: shopping works the same without it.
 */
export function AccountButton({ signInOn, className }: { signInOn: boolean; className?: string }) {
  const mark = useAccountMark();
  const signedIn = mark !== "";
  // The mark this sign in had no photo for; a new sign in (a new mark) tries again.
  const [missing, setMissing] = useState("");
  const photo = signedIn && missing !== mark && !noPhotoFor(mark);
  const pathname = usePathname() ?? "/";
  if (!signedIn && !signInOn) return null;
  return (
    <Link href={signedIn ? "/account" : signInHref(pathname)} aria-label={signedIn ? "Your account" : "Sign in"} className={cn(ICON_BUTTON, className)}>
      {photo ? (
        <Avatar
          mark={mark}
          onMissing={() => {
            rememberNoPhoto(mark);
            setMissing(mark);
          }}
          className="size-7"
        />
      ) : (
        <UserRound aria-hidden className="size-5" strokeWidth={1.5} />
      )}
      {signedIn && !photo ? <span aria-hidden className="absolute right-2.5 bottom-2.5 size-1.5 rounded-full bg-ink" /> : null}
    </Link>
  );
}

/** The same in the phone menu, as a line under the menu's links. */
export function AccountMenuLink({ signInOn, onPick }: { signInOn: boolean; onPick: () => void }) {
  const signedIn = useSignedIn();
  const pathname = usePathname() ?? "/";
  if (!signedIn && !signInOn) return null;
  return (
    <Link
      href={signedIn ? "/account" : signInHref(pathname)}
      onClick={onPick}
      className="tracking-label flex min-h-11 items-center gap-2 text-xs uppercase text-foreground outline-none focus-visible:underline"
    >
      <UserRound aria-hidden className="size-4" strokeWidth={1.5} />
      {signedIn ? "Your account" : "Sign in"}
    </Link>
  );
}
