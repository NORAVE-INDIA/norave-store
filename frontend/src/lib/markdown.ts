import type { Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";

/**
 * The Markdown that Mission Control writes (S6f), checked the same way on the
 * Mission Control server (backend internal/site/markdown.go). Two kinds:
 *
 * - a line (eyebrow, headline): bold and italic only, one line of words;
 * - a text (home body, footer note): paragraphs, bold, italic, links and lists.
 *
 * Raw HTML is never rendered: it shows as the plain text that was typed.
 */

/** The elements a text may hold. Anything else is unwrapped to its words. */
export const TEXT_ELEMENTS = ["p", "strong", "em", "a", "ul", "ol", "li", "br"];

/** A document (privacy, terms) may also hold `##` and `###` headings. Never `#`: its title is the page's h1. */
export const DOCUMENT_ELEMENTS = [...TEXT_ELEMENTS, "h2", "h3"];

/**
 * Where a link may lead: a page on this store, an https address or an email
 * address. Anything else loses its link and stays as words.
 */
export function safeHref(url: string): string {
  const u = url.trim();
  // Browsers drop tabs and newlines inside a link, so "/\t/evil.test" would become "//evil.test".
  if (/[\u0000-\u001f\u007f]/.test(u)) return "";
  if (u.startsWith("/") && !u.startsWith("//") && !u.includes("\\")) return u;
  if (/^https:\/\/[^\s/?#]+/i.test(u)) return u;
  if (/^mailto:[^\s@/?]+@[^\s@/?]+$/i.test(u)) return u;
  return "";
}

/**
 * Makes an email address typed as plain words into a link (Markdown's `<name@site.com>`), so "Write to us at
 * norave.india@gmail.com" can be tapped. An address already inside a link or brackets is left as it is.
 */
export function linkEmails(md: string): string {
  return md.replace(/(^|[\s(])([\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,})(?=$|[\s).,;:!?])/gim, "$1<$2>");
}

/** One stretch of words with the same marks. */
export type Run = { text: string; strong: boolean; em: boolean };
/** A word, made of one or more runs (a word can be part bold). */
export type Word = Run[];

function runsOf(md: string): Run[] {
  const out: Run[] = [];
  const push = (text: string, strong: boolean, em: boolean) => out.push({ text, strong, em });
  const walk = (n: Nodes, strong: boolean, em: boolean) => {
    switch (n.type) {
      case "text":
      case "html":
      case "inlineCode":
        push(n.value, strong, em);
        return;
      case "break":
        push(" ", strong, em);
        return;
      case "strong":
        n.children.forEach((c) => walk(c, true, em));
        return;
      case "emphasis":
        n.children.forEach((c) => walk(c, strong, true));
        return;
      default:
        if ("children" in n) {
          // Blocks (paragraphs, list items) are kept apart by a space; words inside a paragraph are not.
          const blocks = n.type === "root" || n.type === "list" || n.type === "listItem" || n.type === "blockquote";
          n.children.forEach((c, i) => {
            if (blocks && i > 0) push(" ", strong, em);
            walk(c as Nodes, strong, em);
          });
        } else if ("value" in n && typeof n.value === "string") {
          push(n.value, strong, em);
        }
    }
  };
  walk(fromMarkdown(md), false, false);
  return out;
}

/** A line split into words, each keeping its bold and italic parts. */
export function lineWords(md: string): Word[] {
  const words: Word[] = [];
  let word: Word = [];
  for (const run of runsOf(md)) {
    for (const part of run.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        if (word.length) words.push(word);
        word = [];
      } else {
        word.push({ text: part, strong: run.strong, em: run.em });
      }
    }
  }
  if (word.length) words.push(word);
  return words;
}

/** The words of a line as plain text, for screen readers and page titles. */
export function plainLine(words: Word[]): string {
  return words.map((w) => w.map((r) => r.text).join("")).join(" ");
}
