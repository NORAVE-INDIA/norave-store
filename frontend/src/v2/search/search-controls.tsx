"use client";

import { Search } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useOptimistic, useRef, useState, useTransition } from "react";

import { OffersChip } from "@/features/collections/offers-chip";
import { rememberSearch } from "@/features/search/recent-searches";
import { track } from "@/lib/analytics/track";
import { cleanSearch, SEARCH_MAX, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { type Side, withSide } from "@/lib/side/side";
import { useAskSide } from "@/lib/side/side-store";
import { cn } from "@/lib/utils";

import { SEARCH_FIELD, SEARCH_ROW } from "./layout";
import { RotatingHint } from "./rotating-hint";
import { Suggest } from "./suggest";
import { useVoice, VoiceEnd } from "./voice";
import { VoiceGlow } from "./voice-ring";

// The ink circle at the field's end, sized to sit inside it with an even margin, with the house's small press.
const SUBMIT =
  "grid size-11 shrink-0 place-items-center rounded-full bg-foreground text-background outline-none transition-[scale,box-shadow] duration-[120ms,240ms] ease-snap active:scale-[0.94] season-edge focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

const address = (q: string, offers: boolean, side: Side | null) => {
  const params = new URLSearchParams({ q });
  if (offers) params.set("offers", "1");
  return withSide(`/search?${params}`, side);
};

/**
 * The search page's field and Offers, over its results (Phase 19e3). New words or Offers fade the old results until
 * the new ones arrive, so a slow connection never looks like nothing happened. Without scripts it is a plain form.
 * While the shopper types new words, suggestions take the results' place (owner, 10 Dec 2026). The page keys this by
 * the words searched, so a new search starts with its own words in the field.
 */
type Props = {
  q: string;
  offers: boolean;
  /** Shown from the moment a new search is sent until its page arrives: the results' own skeleton. */
  sending: ReactNode;
  children: ReactNode;
};

export function SearchControls({ q, offers, sending: sendingShape, children }: Props) {
  const router = useRouter();
  const side = useAskSide();
  // Two waits: Offers fades the same search's results; new words show the results' skeleton, so the suggestions for
  // the words (read without Groq) never say "Nothing matches" just before the real results arrive.
  const [pending, startTransition] = useTransition();
  const [sending, startSending] = useTransition();
  const [shownOffers, setShownOffers] = useOptimistic(offers);
  const [text, setText] = useState(q);
  const field = useRef<HTMLInputElement>(null);
  const go = (raw: string) => {
    const words = cleanSearch(raw);
    // Kept on this device, so the empty search page offers it again.
    if (searchLength(words) >= SEARCH_MIN) rememberSearch(words);
    startSending(() => router.push(address(words, shownOffers, side)));
  };
  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    go(String(new FormData(e.currentTarget).get("q") ?? ""));
  };
  // A suggestion's words in the field with a space after, so the shopper carries on typing.
  const fill = (words: string) => {
    setText(`${words} `);
    field.current?.focus();
  };
  // Words heard fill the field as they come; the whole sentence searches at once.
  const voice = useVoice({
    field,
    onText: setText,
    onDone: (heard) => {
      setText(heard);
      go(heard);
    },
  });
  const typing = cleanSearch(text) !== "" && cleanSearch(text) !== q;
  const toggleOffers = () => {
    const next = !shownOffers;
    track("filter", { slug: "search", offers: next });
    startTransition(() => {
      setShownOffers(next);
      router.replace(address(q, next, side), { scroll: false });
    });
  };
  return (
    <>
      <div className={SEARCH_ROW}>
        <form action="/search" role="search" onSubmit={search} className={cn(SEARCH_FIELD, "relative")}>
          {/* The field's edge glows with the voice while the mic listens. */}
          <AnimatePresence>{voice.phase !== "idle" ? <VoiceGlow key="glow" phase={voice.phase} ear={voice.ear} /> : null}</AnimatePresence>
          {/* The house's lines stand in for the placeholder until a word is typed or the mic has something to say. */}
          <span className="relative flex h-full min-w-0 flex-1">
            {text === "" && !voice.hint ? <RotatingHint className="inset-x-0" /> : null}
            <input
              ref={field}
              name="q"
              type="search"
              value={text}
              onChange={(e) => {
                // Typing takes over from the mic, so its words never land on top of what is typed.
                if (voice.phase !== "idle") voice.cancel();
                setText(e.target.value);
              }}
              aria-label="Search the store"
              placeholder={voice.hint}
              enterKeyHint="search"
              maxLength={SEARCH_MAX}
              autoComplete="off"
              className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
            />
          </span>
          {/* New words keep Offers as it is, scripts or not. */}
          {shownOffers ? <input type="hidden" name="offers" value="1" /> : null}
          {side ? <input type="hidden" name="for" value={side} /> : null}
          {/* The magnifier is the button (owner, 10 Dec 2026): the word Search already heads the page. */}
          {/* While the mic listens the orb covers the magnifier, and gives it back when done. */}
          <VoiceEnd voice={voice}>
            <button type="submit" aria-label="Search" aria-busy={pending} className={SUBMIT}>
              <Search aria-hidden strokeWidth={1.75} className="size-[1.15rem]" />
            </button>
          </VoiceEnd>
        </form>
        {q ? <OffersChip on={shownOffers} onToggle={toggleOffers} /> : null}
      </div>
      <div aria-busy={pending || sending} className={cn("transition-opacity duration-200 motion-reduce:transition-none", pending && "opacity-50")}>
        {sending ? sendingShape : typing ? <Suggest text={text} onSearch={go} onFill={fill} listening={voice.phase !== "idle"} /> : children}
      </div>
    </>
  );
}
