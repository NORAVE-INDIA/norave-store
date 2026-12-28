import { searchStore, type SearchResult, type StoryHit } from "@/lib/api/collections";
import { loadStories } from "@/lib/api/pages-load";
import type { Story } from "@/lib/api/sections";

const STORIES = 3;
/** The small words of a question ("how to care for a felt hat"), which never decide a match. */
const SMALL = new Set(["a", "an", "and", "are", "can", "do", "does", "for", "how", "i", "in", "is", "it", "my", "of", "on", "or", "the", "to", "what", "when", "which", "with", "your"]);
const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** "hats" and "hat" are the same word here. */
const stem = (w: string) => (w.length > 3 ? w.replace(/s$/, "") : w);

/**
 * The stories whose title, few words or search description hold every word searched for, newest first.
 * shortcut: the words inside a story are not read; ask the API to search them when there are many stories.
 */
export function matchStories(q: string, stories: Story[]): StoryHit[] {
  const asked = wordsOf(q).filter((w) => !SMALL.has(w)).map(stem);
  if (asked.length === 0) return [];
  return stories
    .filter((s) => {
      const has = wordsOf(`${s.title} ${s.story.excerpt} ${s.seo.description}`);
      return asked.every((a) => has.some((w) => w.startsWith(a)));
    })
    .slice(0, STORIES)
    .map((s) => ({ slug: s.slug, title: s.title, image: s.story.image, focus: s.story.focus, date: s.story.date }));
}

/** A search of the whole store, or of one side: its pieces and collections, and the Journal's stories (never among offers). An outage of the stories leaves only them out. */
export async function searchAll(q: string, limit: number, options: Parameters<typeof searchStore>[2] = {}): Promise<SearchResult> {
  const [result, journal] = await Promise.all([searchStore(q, limit, options), options.offers ? null : loadStories(options.side)]);
  return { ...result, stories: journal?.state === "ready" ? matchStories(result.corrected || q, journal.stories) : [] };
}
