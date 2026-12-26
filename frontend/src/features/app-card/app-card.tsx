"use client";

import { X } from "lucide-react";
import { AnimatePresence, domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { ButtonIcon } from "@/components/shared/button-icon";
import { MarkdownLine } from "@/components/shared/markdown";
import { OUTLINE_BUTTON, SOLID_BUTTON, TEXT_BUTTON } from "@/components/shared/solid-button";
import { useSignedIn } from "@/features/account/use-signed-in";
import { accountApps, answerApp, APP_COOKIE, readAppCookie, resting, tellAccount } from "@/lib/app-card";
import { APP_WORDS, type AppWords } from "@/lib/app-words";
import { cardPage, offersCard, type Way } from "@/lib/home-screen";
import { duration, ease } from "@/lib/motion";
import { FIELD, useTyping } from "@/lib/use-typing";
import { cn } from "@/lib/utils";
import { useSheetHistory } from "@/v2/sheet-history";

import { AppSteps } from "./app-steps";
import { askBrowser, count, onAskToAdd, onComputer, systemNow, useWay } from "./use-way";

/** The page settles first; while something else has the shopper's attention, the card looks again after the same wait. */
const WAIT_MS = 1500;

/** What the card gives way to: a page not found, the code's welcome line, a loading page, an open sheet or menu, a field being typed in. */
const BUSY = `[data-no-app-card], [data-loading-screen], [role=dialog], [role=menu], [role=listbox], ${FIELD}:focus`;

const FIRST = "nv-first-page";

/** Whether the shopper is past the first page of this visit to the tab. Remembers the first page itself. */
function pastFirstPage(path: string): boolean {
  try {
    const first = sessionStorage.getItem(FIRST);
    if (first === null) {
      sessionStorage.setItem(FIRST, path);
      return false;
    }
    if (first !== "" && first !== path) sessionStorage.setItem(FIRST, "");
    return first !== path;
  } catch {
    return false; // a browser that keeps nothing: the footer link is still there
  }
}

/** True the first time it is asked in this tab. */
function firstTime(what: string): boolean {
  try {
    if (sessionStorage.getItem(what)) return false;
    sessionStorage.setItem(what, "1");
    return true;
  } catch {
    return false;
  }
}

/** Today's design keeps its sort and filter bar at the foot of these pages on a phone, just where the card would sit. */
const barHere = (path: string, v2: boolean) => !v2 && /^\/(shop|collections)(\/|$)/.test(path) && window.matchMedia("(max-width: 1023px)").matches;

type Kind = "add" | "sign-in";

/**
 * The quiet offer to keep NORAVÉ on the Home Screen (HOME-SCREEN-APP-PLAN.md), from the second page of a visit, once a
 * visit, never over anything else the shopper is doing. Inside the app it is only, once, the line to sign in there.
 * It also answers the footer's link (AppButton). Where visits are not counted (the private preview) it never offers
 * itself and nothing is remembered: the link only opens the steps.
 * The structure follows 21st.dev's Notification Prompt (component 52725, MIT), in the store's own look.
 */
export function AppCard({ words, signInOn, v2, counted }: { words: AppWords; signInOn: boolean; v2: boolean; counted: boolean }) {
  const path = usePathname() ?? "/";
  const way = useWay();
  const signedIn = useSignedIn();
  const typing = useTyping();
  const steps = useSheetHistory();
  const [on, setOn] = useState<Kind | null>(null);
  // Going to another page takes it away for good: Back does not bring it again.
  const [page, setPage] = useState(path);
  if (page !== path) {
    setPage(path);
    setOn(null);
  }
  // One answer each time it shows: a second tap lands on the card while it is still leaving.
  const waiting = useRef(false);
  const still = useReducedMotion() ?? false;

  const kind: Kind = way === "app" ? "sign-in" : "add";

  useEffect(() => {
    if (!counted) return;
    const later = pastFirstPage(path);
    const wanted = () =>
      kind === "sign-in"
        ? signInOn && !signedIn && readAppCookie(APP_COOKIE.app) !== "2"
        : later && offersCard(way) && !resting(readAppCookie(APP_COOKIE.card)) && !readAppCookie(APP_COOKIE.shown);
    if (!cardPage(path) || !wanted() || barHere(path, v2)) return;
    // Where this account opens the store as an app, null until it is known.
    let apps: string[] | null = signedIn && kind === "add" ? null : [];
    if (!apps) void accountApps().then((a) => (apps = a));
    const look = window.setInterval(() => {
      // Asked again now: another tab may have answered since.
      if (!wanted() || apps?.includes(systemNow())) return window.clearInterval(look);
      if (!apps || document.hidden || document.querySelector(BUSY)) return;
      window.clearInterval(look);
      setOn(kind);
      waiting.current = true;
      answerApp(kind === "sign-in" ? "offered" : "shown");
      if (kind === "add") count("shown");
    }, WAIT_MS);
    return () => window.clearInterval(look);
  }, [path, way, kind, signedIn, signInOn, v2, counted]);

  // Running as the app: remembered on this device, on the account once signed in, and counted once each time it opens.
  useEffect(() => {
    if (way !== "app" || !counted) return;
    if (firstTime("nv-app-open")) {
      const first = !readAppCookie(APP_COOKIE.app);
      if (first) answerApp("opened");
      count(first ? "first_open" : "open");
    }
    const system = systemNow();
    if (signedIn && system !== "other" && firstTime("nv-app-told")) tellAccount(system);
  }, [way, signedIn, counted]);

  // The browser added it, from its own menu or ours.
  useEffect(() => {
    if (!counted) return;
    const added = () => {
      answerApp("added");
      count("added");
      setOn(null);
    };
    window.addEventListener("appinstalled", added);
    return () => window.removeEventListener("appinstalled", added);
  }, [counted]);

  /** Takes the card away; false when it was already answered. */
  const leave = () => {
    const first = waiting.current;
    waiting.current = false;
    setOn(null);
    return first;
  };
  const close = () => {
    if (!leave() || kind !== "add") return;
    answerApp("later");
    count("dismissed");
  };
  const say = () => {
    if (!counted) return;
    answerApp("added");
    count("added");
  };
  /** The browser's own box where it offers one, else the steps. */
  const add = async () => {
    const answer = await askBrowser();
    if (answer === "asking") return;
    if (answer === "accepted") return answerApp("added"); // counted when the browser says it is done, above
    if (counted) {
      answerApp("later");
      count(answer === "dismissed" ? "dismissed" : "steps");
    }
    if (answer === "none") steps.onOpenChange(true);
  };
  const asked = useEffectEvent(() => {
    leave();
    void add();
  });
  useEffect(() => onAskToAdd(() => asked()), []);

  return (
    <>
      <LazyMotion features={domAnimation}>
        <AnimatePresence>
          {on && on === kind && !typing ? (
            <m.aside
              key={on}
              aria-label={on === "add" ? words.title : words.signin_line}
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
              }}
              initial={still ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: still ? 0 : 8, transition: { duration: duration.fast, ease } }}
              transition={{ duration: duration.base, ease }}
              className={cn(
                "fixed inset-x-(--gutter) z-40 mx-auto max-w-md border border-border bg-background p-4 md:right-6 md:bottom-6 md:left-auto md:mx-0 md:w-96 v2:rounded-card v2:bg-card v2:shadow-lift",
                // Above the new store's dock on a phone.
                v2 ? "bottom-[calc(max(14px,env(safe-area-inset-bottom))+76px)]" : "bottom-[max(1rem,env(safe-area-inset-bottom))]",
              )}
            >
              {on === "add" ? (
                <Offer words={words} way={way} onShow={() => leave() && void add()} onLater={close} onAdded={() => leave() && say()} />
              ) : (
                <SignInLine words={words} path={path} onClose={close} />
              )}
            </m.aside>
          ) : null}
        </AnimatePresence>
      </LazyMotion>
      <AppSteps
        way={way}
        words={words}
        open={steps.open}
        onOpenChange={steps.onOpenChange}
        onAdded={() => {
          say();
          steps.onOpenChange(false);
        }}
      />
    </>
  );
}

/** The icon as it will look on the Home Screen, the words, and the cross. */
function Head({ title, line, close, onClose }: { title: string; line?: string; close: string; onClose: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <Image src="/brand/app-192.png" alt="" width={48} height={48} unoptimized className="size-12 shrink-0 rounded-[22%] border border-border" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-display text-lg leading-snug text-balance text-foreground">
          <MarkdownLine text={title} />
        </p>
        {line ? (
          <p className="text-sm leading-snug text-pretty text-muted-foreground">
            <MarkdownLine text={line} />
          </p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label={close}
        onClick={onClose}
        className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center self-start text-foreground outline-none transition-transform duration-120 ease-snap active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring v2:rounded-full"
      >
        <X aria-hidden strokeWidth={1.5} className="size-4" />
      </button>
    </div>
  );
}

type OfferProps = { words: AppWords; way: Way; onShow: () => void; onLater: () => void; onAdded: () => void };

function Offer({ words, way, onShow, onLater, onAdded }: OfferProps) {
  const main = way === "offer" ? "add" : "show";
  return (
    <>
      <Head title={words.title} line={onComputer() ? words.line_computer : words.line_phone} close={words.close} onClose={onLater} />
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={onLater} className={cn(OUTLINE_BUTTON, "min-w-0 flex-1 px-3")}>
          <ButtonIcon label={APP_WORDS.later} />
          {words.later}
        </button>
        <button type="button" onClick={onShow} className={cn(SOLID_BUTTON, "min-w-0 flex-1 px-3 v2:h-12")}>
          <ButtonIcon label={APP_WORDS[main]} />
          {words[main]}
        </button>
      </div>
      <button type="button" onClick={onAdded} className={cn(TEXT_BUTTON, "mx-auto mt-1 -mb-2 flex")}>
        {words.added}
      </button>
    </>
  );
}

function SignInLine({ words, path, onClose }: { words: AppWords; path: string; onClose: () => void }) {
  return (
    <>
      <Head title={words.signin_line} close={words.close} onClose={onClose} />
      <Link href={path === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(path)}`} className={cn(SOLID_BUTTON, "mt-4 v2:h-12")}>
        <ButtonIcon label={APP_WORDS.signin_button} />
        {words.signin_button}
      </Link>
    </>
  );
}
