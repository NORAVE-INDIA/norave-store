"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type RefObject, useRef, useState } from "react";

import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { track } from "@/lib/analytics/track";
import { cleanSearch, SEARCH_MAX, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { cn } from "@/lib/utils";

import { forgetSearch, readRecent, rememberSearch } from "./recent-searches";
import { PanelResults, RecentList } from "./search-results";
import { useSearch } from "./use-search";

const ICON_BUTTON = "inline-flex size-11 items-center justify-center text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The search button in the top bar. It opens a full width panel with results as the shopper types. The panel and its
 * searching only exist while it is open, so the button costs every page nothing.
 */
export function SearchButton({ className, children }: { className?: string; children?: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // Kept while the panel is closed, so opening it again shows the last search.
  const [text, setText] = useState("");
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* children: the new store's search bar or dock button draw their own face (className replaces the icon's). */}
      <SheetTrigger aria-label="Search" className={children ? className : cn(ICON_BUTTON, className)}>
        {children ?? <Search aria-hidden className="size-5" strokeWidth={1.5} />}
      </SheetTrigger>
      <SheetContent side="top" showCloseButton={false} initialFocus={input} className="gap-0 border-border p-0">
        <SheetTitle className="sr-only">Search the store</SheetTitle>
        <SearchPanel input={input} text={text} onText={setText} onClose={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

type PanelProps = {
  input: RefObject<HTMLInputElement | null>;
  text: string;
  onText: (text: string) => void;
  onClose: () => void;
};

function SearchPanel({ input, text, onText, onClose }: PanelProps) {
  const router = useRouter();
  const [recent, setRecent] = useState<string[]>(readRecent);
  const search = useSearch(text);
  const term = cleanSearch(text);
  const ready = searchLength(term) >= SEARCH_MIN;

  const remember = () => {
    if (ready) setRecent(rememberSearch(term));
  };
  const seeAll = () => {
    if (!ready) return;
    remember();
    onClose();
    router.push(`/search?q=${encodeURIComponent(term)}`);
  };
  // A result was opened: the search is kept for next time and counted (See all is counted by the search page).
  const opened = () => {
    remember();
    if (ready) track("search", { q: term, results: search.result?.total ?? 0 });
    onClose();
  };

  return (
    <>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          seeAll();
        }}
        className="container-page flex h-16 items-center gap-3 md:h-20"
      >
        <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
        <input
          ref={input}
          type="search"
          value={text}
          onChange={(e) => onText(e.target.value)}
          aria-label="Search the store"
          placeholder="Search the store"
          enterKeyHint="search"
          maxLength={SEARCH_MAX}
          autoComplete="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent font-display text-xl text-foreground outline-none placeholder:text-muted-foreground md:text-2xl [&::-webkit-search-cancel-button]:appearance-none"
        />
        <SheetClose aria-label="Close search" className={cn(ICON_BUTTON, "-mr-3 shrink-0")}>
          <X aria-hidden className="size-5" strokeWidth={1.5} />
        </SheetClose>
      </form>
      <div className="max-h-[min(70dvh,40rem)] overflow-y-auto overscroll-contain border-t border-border">
        <div className="container-page py-6 md:py-8">
          {ready ? (
            <PanelResults search={search} query={term} onOpen={opened} onSeeAll={seeAll} />
          ) : (
            <RecentList items={recent} onPick={onText} onForget={(t) => setRecent(forgetSearch(t))} />
          )}
        </div>
      </div>
    </>
  );
}
