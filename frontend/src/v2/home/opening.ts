import type { Section, SectionOf } from "@/lib/api/sections";

/** The story reel at the top of the home page: the hero's words (if any) and the Featured pieces it plays. */
export type Reel = { hero: SectionOf<"hero"> | null; featured: SectionOf<"featured">[] };

/**
 * The opening of the new store's home page (Phase 19d): the sections at the top that come before the promise row and
 * the rail. A hero without the hat followed by Featured sections, or a run of Featured sections, plays as one story
 * reel. A hero on its own (the hat hero too) or a photo first is the opening by itself. Anything else first leaves no
 * opening, and the page keeps Mission Control's order.
 */
export function openingOf(sections: Section[]): { reel: Reel | null; size: number } {
  const first = sections[0];
  if (!first) return { reel: null, size: 0 };
  const hero = first.type === "hero" && !first.hat ? first : null;
  let i = hero ? 1 : 0;
  const featured: SectionOf<"featured">[] = [];
  for (let s = sections[i]; s?.type === "featured"; s = sections[++i]) featured.push(s);
  if (featured.length > 0) return { reel: { hero, featured }, size: i };
  return { reel: null, size: first.type === "hero" || first.type === "photo" ? 1 : 0 };
}

/**
 * The home page's trending rail stands right after the opening (owner, 8 Dec 2026). The page builder still decides
 * whether there is a rail: its first Trending section moves there and any other is left out, as a page shows one rail.
 */
export function railAfterOpening(sections: Section[], size: number): Section[] {
  const rail = sections.find((s) => s.type === "trending");
  if (!rail || size === 0) return sections;
  return [...sections.slice(0, size), rail, ...sections.slice(size).filter((s) => s.type !== "trending")];
}
