import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

/**
 * Helpers for document sections (S11a: privacy, terms and other long reading pages): the id of each heading, the
 * contents list, and the "Last updated" day. The heading ids here and the ids the Markdown puts on the headings come
 * from the same functions, so a contents link always lands on its part.
 */

export type DocHeading = { id: string; text: string; level: 2 | 3 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A heading's words as an address part: "Your rights" is "your-rights". Accents are dropped; nothing left is "part". */
export function headingSlug(text: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "part";
}

/** Gives each heading a unique id in page order: the second "Contact" is "contact-2", the third "contact-3". */
export function idMaker(): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const base = headingSlug(text);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
}

/** The words of a Markdown node as the reader sees them: links keep their words, marks and images go. */
function wordsOf(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (node.type === "image" || node.type === "html") return node.type === "html" ? node.value : "";
  return "children" in node ? (node.children as Nodes[]).map(wordsOf).join("") : "";
}

/**
 * The `##` and `###` headings of a document body, in order, with the ids the rendered headings get. Read with the
 * same Markdown reader the page uses, so underlined headings count and a `##` inside a code block does not. A `#`
 * heading is not one of them: the document's own title is the page's only h1.
 */
export function documentHeadings(body: string): DocHeading[] {
  const next = idMaker();
  const out: DocHeading[] = [];
  for (const node of fromMarkdown(body).children) {
    if (node.type !== "heading" || (node.depth !== 2 && node.depth !== 3)) continue;
    const text = wordsOf(node).replace(/\s+/g, " ").trim();
    if (!text) continue;
    out.push({ id: next(text), text, level: node.depth });
  }
  return out;
}

/** "2026-11-16" as "16 Nov 2026"; anything else as "". Read as a calendar day, so no time zone can move it. */
export function updatedLabel(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return "";
  const month = Number(m[2]);
  const date = Number(m[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return "";
  return `${date} ${MONTHS[month - 1]} ${m[1]}`;
}
