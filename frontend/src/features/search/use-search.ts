"use client";

import { useEffect, useState } from "react";

import { cleanSearch, SEARCH_MIN, searchLength } from "@/lib/api/collection-query";
import { type SearchResult, searchSchema } from "@/lib/api/collections";

import type { SearchState } from "./search-results";

/** A short pause after the last key, so a fast typist sends one search, not one per letter. */
const WAIT_MS = 180;

type Answer = { term: string; status: "done" | "error"; result: SearchResult | null };

/** Results for what the shopper is typing, a moment after they pause. An older answer never replaces a newer one. */
export function useSearch(text: string): SearchState {
  const term = cleanSearch(text);
  const ready = searchLength(term) >= SEARCH_MIN;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [last, setLast] = useState<SearchResult | null>(null);

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal, headers: { accept: "application/json" } })
        .then(async (res) => {
          if (!res.ok) throw new Error(`Search answered ${res.status}`);
          const result = searchSchema.parse(await res.json());
          setAnswer({ term, status: "done", result });
          setLast(result);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setAnswer({ term, status: "error", result: null });
        });
    }, WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [term, ready]);

  if (!ready) return { status: "idle", result: null };
  if (answer?.term === term) return { status: answer.status, result: answer.result };
  // Still waiting: the last results stay on screen, dimmed, so the panel never jumps.
  return { status: "loading", result: last };
}
