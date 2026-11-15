import type { Section, SectionOf } from "@/lib/api/sections";
import { lineWords, plainLine } from "@/lib/markdown";

export type Person = SectionOf<"person">;

/** What a page draws, in order: a section on its own, or a run of people side by side as one grid. */
export type PageBlock = { kind: "one"; section: Exclude<Section, Person>; index: number } | { kind: "people"; people: Person[]; index: number };

/**
 * Groups each run of person sections that sit next to each other into one block, so a page's partners show as one
 * grid. A section between two runs (a heading, a photo) makes two grids. index is the place of the block's first
 * section, so the page's other rules (which section is the title, which photo loads first) still line up.
 */
export function groupPeople(sections: readonly Section[]): PageBlock[] {
  const out: PageBlock[] = [];
  sections.forEach((s, index) => {
    const last = out[out.length - 1];
    if (s.type !== "person") out.push({ kind: "one", section: s, index });
    else if (last?.kind === "people") last.people.push(s);
    else out.push({ kind: "people", people: [s], index });
  });
  return out;
}

/** The initials shown in place of a portrait: the first letter of the first and the last word of the name. */
export function initials(name: string): string {
  const words = plainLine(lineWords(name)).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first: string = Array.from(words[0])[0] ?? "";
  const last: string = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toLocaleUpperCase("en-IN");
}
