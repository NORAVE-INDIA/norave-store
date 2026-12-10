"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Search, X } from "lucide-react";
import { type RefObject, useRef, useState } from "react";

import { useSearchPanel } from "@/features/search/use-search-panel";
import { SEARCH_MAX } from "@/lib/api/collection-query";
import { cn } from "@/lib/utils";

import { ROUND } from "../look";
import { useSheetHistory } from "../sheet-history";
import { Recent, Results } from "./results";
import { MicButton, useVoice } from "./voice";

// Leaving is quicker than arriving: the bar drops in on the drawer curve and lifts away faster.
const RISE =
  "transition-transform duration-300 ease-drawer group-data-[ending-style]:duration-200 group-data-[starting-style]:-translate-y-4 group-data-[starting-style]:scale-[0.96] group-data-[ending-style]:-translate-y-4";

type PanelProps = {
  input: RefObject<HTMLInputElement | null>;
  placeholder: string;
  text: string;
  onText: (text: string) => void;
  onClose: () => void;
};

/** The open search: the bar at the top, the results under it. */
function Panel({ input, placeholder, text, onText, onClose }: PanelProps) {
  const { search, term, ready, recent, seeAll, opened, forget } = useSearchPanel(text, onClose, { replace: true });
  // Words heard fill the field, so the results follow them as if typed.
  const voice = useVoice({ field: input, onText, onDone: onText });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-(--gutter) pt-2 pb-8 md:mx-auto md:w-full md:max-w-2xl">
        {ready ? <Results search={search} query={term} onOpen={opened} onSeeAll={seeAll} /> : <Recent items={recent} onPick={onText} onForget={forget} />}
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          seeAll();
        }}
        className={cn(RISE, "order-first flex items-center gap-2 px-(--gutter) pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 md:mx-auto md:w-full md:max-w-2xl md:pt-6 md:pb-4")}
      >
        <label className="flex h-13 min-w-0 flex-1 items-center gap-3 rounded-full border border-border bg-card pr-2 pl-4 shadow-lift focus-within:border-foreground/40">
          <Search aria-hidden strokeWidth={1.5} className="size-5 shrink-0 text-muted-foreground" />
          <input
            ref={input}
            type="search"
            value={text}
            onChange={(e) => onText(e.target.value)}
            aria-label={placeholder}
            placeholder={voice.hint || placeholder}
            enterKeyHint="search"
            maxLength={SEARCH_MAX}
            autoComplete="off"
            spellCheck={false}
            // 16px or more, so a phone never zooms in on the field.
            className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
          />
          {text ? (
            <button
              type="button"
              aria-label="Clear the search"
              onClick={() => {
                onText("");
                input.current?.focus();
              }}
              className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors duration-200 hover:text-foreground"
            >
              <X aria-hidden strokeWidth={1.5} className="size-4" />
            </button>
          ) : null}
          <MicButton voice={voice} />
        </label>
        <Dialog.Close aria-label="Close search" className={cn(ROUND, "size-13 shrink-0")}>
          <X aria-hidden strokeWidth={1.5} className="size-5" />
        </Dialog.Close>
      </form>
    </div>
  );
}

/**
 * The new store's search (Phase 19c): a tap on search, in the dock or the header, drops a round search bar in at the
 * top like the phone's own apps, with the results under it. The words typed are kept for the next
 * time it opens. className and children are the button's own look, so the dock and the header each draw theirs; label
 * (its spoken name) and placeholder are Mission Control's frame words.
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
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xl transition-opacity duration-300 data-[ending-style]:opacity-0 data-[ending-style]:duration-200 data-[starting-style]:opacity-0" />
        <Dialog.Popup
          initialFocus={input}
          // Back to the search button only after a keyboard close (Esc), so a tap never leaves a ring on the dock.
          finalFocus={(closeType) => closeType === "keyboard"}
          // base-ui waits for this fade before it closes, so the bar's own drop has time to finish.
          className="group fixed inset-x-0 top-0 z-50 h-dvh outline-none transition-opacity duration-300 data-[ending-style]:duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0"
        >
          <Dialog.Title className="sr-only">{placeholder}</Dialog.Title>
          <Panel input={input} placeholder={placeholder} text={text} onText={setText} onClose={leave} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
