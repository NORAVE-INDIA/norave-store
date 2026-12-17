"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type RefObject, useRef, useState } from "react";

import { useSearchPanel } from "@/features/search/use-search-panel";
import { cleanSearch, SEARCH_MAX } from "@/lib/api/collection-query";
import type { SearchPart } from "@/lib/api/collections";
import { cn } from "@/lib/utils";

import { ease } from "../motion";
import { useSheetHistory } from "../sheet-history";
import { Recent, Results } from "./results";
import { RotatingHint } from "./rotating-hint";
import { MicButton, useVoice } from "./voice";
import { VoiceGlow } from "./voice-ring";

/** The floating bar's glass: the page shows through it softly; nothing behind the bar is blurred. */
const GLASS = "border border-border/70 bg-card/85 shadow-lift backdrop-blur-2xl backdrop-saturate-150";

/** While the field is empty a soft lit caret breathes where the words will start, like an assistant waiting. */
function WaitingCaret() {
  const reduce = useReducedMotion();
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-0 h-7 w-[2px] -translate-y-1/2 rounded-full bg-foreground shadow-[0_0_10px_1px_color-mix(in_oklab,var(--foreground)_55%,transparent)]"
      initial={{ opacity: 0, scaleY: 0.4 }}
      animate={reduce ? { opacity: 1, scaleY: 1 } : { opacity: [1, 0.35, 1], scaleY: 1 }}
      // Its own quick fade out: the breathing below repeats for ever and would never let it go.
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={reduce ? { duration: 0 } : { opacity: { duration: 1.4, repeat: Infinity, ease: "easeInOut" }, scaleY: { duration: 0.3, ease: ease.out } }}
    />
  );
}

type PanelProps = {
  input: RefObject<HTMLInputElement | null>;
  placeholder: string;
  text: string;
  onText: (text: string) => void;
  onClose: () => void;
};

/** The open search: the floating bar, and what it finds under it once there is something to show. */
function Panel({ input, placeholder, text, onText, onClose }: PanelProps) {
  // A finished voice search is read by Groq; words typed are read by the store's own rules as they come (Groq reads
  // them on Enter, on the search page). Both belong to the words they came with, so new words start afresh.
  const [heard, setHeard] = useState<string | null>(null);
  const [closed, setClosed] = useState<{ words: string; parts: SearchPart[] }>({ words: "", parts: [] });
  const words = cleanSearch(text);
  const drop = closed.words === words ? closed.parts : [];
  const { search, term, ready, recent, seeAll, opened, forget } = useSearchPanel(text, onClose, { replace: true, ai: heard === words, drop });
  // Words heard fill the field, so the results follow them as if typed.
  const voice = useVoice({
    field: input,
    onText,
    onDone: (said) => {
      onText(said);
      setHeard(cleanSearch(said));
    },
  });
  const listening = voice.phase !== "idle";
  const below = ready || recent.length > 0;
  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          seeAll();
        }}
        className={cn(GLASS, "relative flex h-16 items-center gap-2 rounded-full pr-2.5 pl-7 transition-[border-color] duration-200 focus-within:border-foreground/30")}
      >
        <AnimatePresence>{listening ? <VoiceGlow key="glow" phase={voice.phase} ear={voice.ear} /> : null}</AnimatePresence>
        <span className="relative flex h-full min-w-0 flex-1 items-center">
          <AnimatePresence>{text === "" && !listening ? <WaitingCaret key="caret" /> : null}</AnimatePresence>
          {/* The house's lines stand in for the placeholder until a word is typed or the mic has something to say. */}
          {text === "" && !voice.hint ? <RotatingHint className="right-0 left-3 text-xl" /> : null}
          <input
            ref={input}
            type="search"
            value={text}
            onChange={(e) => {
              // Typing takes over from the mic, so its words never land on top of what is typed.
              if (listening) voice.cancel();
              onText(e.target.value);
            }}
            aria-label={placeholder}
            placeholder={voice.hint}
            enterKeyHint="search"
            maxLength={SEARCH_MAX}
            autoComplete="off"
            spellCheck={false}
            // The lit caret stands in for the browser's own until a word is typed.
            className={cn(
              "h-full min-w-0 flex-1 bg-transparent pl-3 text-xl text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none",
              text === "" && "caret-transparent",
            )}
          />
        </span>
        {text ? (
          <button
            type="button"
            aria-label="Clear the search"
            onClick={() => {
              // A mic still listening would put its words back, so it stops and forgets them.
              voice.cancel();
              onText("");
              input.current?.focus();
            }}
            className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors duration-200 hover:text-foreground"
          >
            <X aria-hidden strokeWidth={1.5} className="size-4" />
          </button>
        ) : null}
        <MicButton voice={voice} />
        {/* Closes as Esc does, and says so: one X beside the field only ever clears the words. */}
        <Dialog.Close
          aria-label="Close search"
          className="ml-1 inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-border px-2 text-xs font-medium tracking-wide text-muted-foreground uppercase outline-none transition-[color,border-color,transform] duration-200 ease-snap hover:border-foreground/30 hover:text-foreground active:scale-[0.94] focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden strokeWidth={1.75} className="size-3.5" />
          Esc
        </Dialog.Close>
      </form>
      <AnimatePresence initial={false}>
        {below ? (
          <motion.div
            key="below"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.15, ease: ease.out } }}
            transition={{ type: "spring", duration: 0.35, bounce: 0.1 }}
            className={cn(GLASS, "max-h-[min(60dvh,34rem)] origin-top overflow-y-auto overscroll-contain rounded-[1.75rem] p-3")}
          >
            {ready ? (
              <Results
                search={search}
                query={term}
                onOpen={opened}
                onSeeAll={seeAll}
                onDrop={(part) => setClosed({ words, parts: [...drop, part] })}
                listening={listening}
                reading={heard === words}
              />
            ) : (
              <Recent items={recent} onPick={onText} onForget={forget} />
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/**
 * The new store's search on a computer (owner, 10 Dec 2026): a tap on the header's search floats a glass bar in near
 * the top, the way a computer's assistant opens, over the page as it is (nothing behind it is blurred or dimmed). A
 * click anywhere else, Esc, Back or the bar's own close button puts it away. It searches as words are typed or
 * spoken, with what it finds under it. The words typed are kept for the next time it opens. className and children
 * are the button's own look; label (its spoken name) and placeholder are Mission Control's frame words.
 */
export function SearchSheet({ label, placeholder, className, children }: { label: string; placeholder: string; className?: string; children: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const { open, onOpenChange, leave } = useSheetHistory();
  const [text, setText] = useState("");
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger aria-label={label} className={className}>
        {children}
      </Dialog.Trigger>
      <Dialog.Portal>
        {/* Clear, so the page stays as it is; it only catches the click that puts the bar away. */}
        <Dialog.Backdrop className="fixed inset-0 z-50" />
        <Dialog.Popup
          initialFocus={input}
          // Back to the search button only after a keyboard close (Esc), so a click never leaves a ring on it.
          finalFocus={(closeType) => closeType === "keyboard"}
          // Floats in from a little above, growing out of a soft blur, and lifts away quicker than it came.
          className="fixed top-[14vh] left-1/2 z-50 w-[min(42rem,calc(100vw-3rem))] -translate-x-1/2 origin-top outline-none transition-[opacity,transform,filter] duration-300 ease-drawer data-[ending-style]:-translate-y-2 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0 data-[ending-style]:blur-[2px] data-[ending-style]:duration-150 data-[starting-style]:-translate-y-3 data-[starting-style]:scale-[0.94] data-[starting-style]:opacity-0 data-[starting-style]:blur-sm motion-reduce:transition-opacity"
        >
          <Dialog.Title className="sr-only">{placeholder}</Dialog.Title>
          <Panel input={input} placeholder={placeholder} text={text} onText={setText} onClose={leave} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
