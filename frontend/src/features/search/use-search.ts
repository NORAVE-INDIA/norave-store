"use client";

import { useEffect, useState } from "react";

import { cleanSearch, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { type SearchPart, type SearchResult, searchSchema } from "@/lib/api/collections";

import { useAskSide } from "@/lib/side/side-store";

import type { SearchState } from "./search-results";

/** A short pause after the last key, so a fast typist sends one search, not one per letter. */
const WAIT_MS = 180;

type Answer = { term: string; status: "done" | "error"; result: SearchResult | null };

/**
 * Results for what the shopper is typing, a moment after they pause. An older answer never replaces a newer one.
 * ai lets Groq read a long search (a finished voice search); drop takes away the parts the shopper closed. It reads the
 * side of the store the shopper is on.
 */
export function useSearch(text: string, { ai = false, drop = [] }: { ai?: boolean; drop?: SearchPart[] } = {}): SearchState {
  const term = cleanSearch(text);
  const ready = searchLength(term) >= SEARCH_MIN;
  const side = useAskSide();
  // One string for the extras, so a new list with the same parts is the same search.
  const extra = (side ? `&for=${side}` : "") + (ai ? "&ai=1" : "") + drop.map((part) => `&drop=${part}`).join("");
  const key = term + extra;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [last, setLast] = useState<SearchResult | null>(null);

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}${extra}`, { signal: ctrl.signal, headers: { accept: "application/json" } })
        .then(async (res) => {
          if (!res.ok) throw new Error(`Search answered ${res.status}`);
          const result = searchSchema.parse(await res.json());
          setAnswer({ term: key, status: "done", result });
          setLast(result);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setAnswer({ term: key, status: "error", result: null });
        });
    }, WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [term, extra, key, ready]);

  if (!ready) return { status: "idle", result: null };
  if (answer?.term === key) return { status: answer.status, result: answer.result };
  // Still waiting: the last results stay on screen, dimmed, so the panel never jumps.
  return { status: "loading", result: last };
}
