import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { visit } from "unist-util-visit";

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

/**
 * Ids the page frame and the sections that can share a page with a document already use, which a heading must
 * never take (a part named "Main" would steal the skip link). Keep in step with the fixed ids in components.
 */
const TAKEN = ["main", "clothing-rail-heading", "trending-heading", "trending-caption"];

/**
 * Gives each heading a unique id in page order: the second "Contact" is "contact-2", the third "contact-3". It counts
 * up until the id is free, so "Contact", "Contact" and "Contact 2" never share "contact-2", and it skips the page's
 * own ids.
 */
export function idMaker(): (text: string) => string {
  const used = new Set<string>(TAKEN);
  return (text) => {
    const base = headingSlug(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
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
  // Every heading in the tree, nested ones too (a heading inside a list item still gets an id on the page), in the
  // same order the page's headingIds plugin numbers them, so the two counters never drift apart.
  visit(fromMarkdown(body), "heading", (node) => {
    if (node.depth !== 2 && node.depth !== 3) return;
    const text = wordsOf(node).replace(/\s+/g, " ").trim();
    if (!text) return;
    out.push({ id: next(text), text, level: node.depth });
  });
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
