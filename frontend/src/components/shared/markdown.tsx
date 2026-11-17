import type { ElementContent, Root } from "hast";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { visit } from "unist-util-visit";

import { idMaker } from "@/lib/document";
import { DOCUMENT_ELEMENTS, lineWords, safeHref, TEXT_ELEMENTS } from "@/lib/markdown";
import { cn } from "@/lib/utils";

import { WordRuns } from "./word-runs";

/** Pasted HTML shows as the words that were typed, never as HTML. Runs before the clean up, which would drop it. */
function rawAsText() {
  return (tree: Root) => {
    visit(tree, "raw", (node, index, parent) => {
      if (parent && typeof index === "number") parent.children[index] = { type: "text", value: node.value };
    });
  };
}

/** The words of a link, for the name a screen reader says. */
function wordsOf(nodes: ElementContent[] = []): string {
  return nodes.map((n) => (n.type === "text" ? n.value : n.type === "element" ? wordsOf(n.children) : "")).join("");
}

const SCHEMA = {
  ...defaultSchema,
  tagNames: TEXT_ELEMENTS,
  attributes: { a: ["href"], ol: ["start"] },
  protocols: { href: ["https", "mailto"] },
  clobber: [],
};

/** A document (S11a) may also hold `##` and `###` headings. Never `#`: the document's own title is the page's h1. */
const DOCUMENT_SCHEMA = { ...SCHEMA, tagNames: DOCUMENT_ELEMENTS };

/**
 * Gives each document heading the id its contents link points at, from the same id maker as the contents list.
 * Runs after the clean up, so the ids are ours and never typed in.
 */
function headingIds() {
  return (tree: Root) => {
    const next = idMaker();
    visit(tree, "element", (node) => {
      if (node.tagName !== "h2" && node.tagName !== "h3") return;
      const words = wordsOf(node.children).replace(/\s+/g, " ").trim();
      if (words) node.properties = { ...node.properties, id: next(words) };
    });
  };
}

const LINK = "underline decoration-current/40 decoration-1 underline-offset-[0.22em] transition-[text-decoration-color] duration-(--duration-base) hover:decoration-current";

// Lists keep their markers inside the line, so they follow the text around them: centred in the phone hero,
// left aligned on desktop and in the footer.
const COMPONENTS: Components = {
  p: ({ children }) => <p>{children}</p>,
  strong: ({ children }) => <strong className="font-medium">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="list-inside list-disc space-y-1 marker:text-current/50">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="list-inside list-decimal space-y-1 marker:text-current/60">
      {children}
    </ol>
  ),
  a: ({ href = "", children, node }) => {
    if (!href) return <>{children}</>;
    if (href.startsWith("/")) {
      return (
        <Link href={href} className={LINK}>
          {children}
        </Link>
      );
    }
    if (href.startsWith("mailto:")) {
      return (
        <a href={href} className={LINK}>
          {children}
        </a>
      );
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${wordsOf(node?.children)} (opens in a new tab)`} className={LINK}>
        {children}
      </a>
    );
  },
};

/** The quiet link beside a document heading: shown on hover and keyboard focus, so a part can be shared. */
function HeadingAnchor({ id, words }: { id?: string; words: string }) {
  if (!id) return null;
  return (
    <a
      href={`#${id}`}
      aria-label={`Link to ${words}`}
      className="ms-3 inline-block font-sans text-[0.6em] font-normal text-muted-foreground no-underline opacity-0 transition-opacity duration-(--duration-fast) group-hover:opacity-100 focus-visible:opacity-100"
    >
      #
    </a>
  );
}

// Long reading pages: lists hang in the margin so the words line up with the paragraphs, and headings open a part
// with room above them. Sizes and spacing are relative, so the reader's own text size carries through.
const DOCUMENT_COMPONENTS: Components = {
  ...COMPONENTS,
  ul: ({ children }) => <ul className="list-outside list-disc space-y-2 ps-[1.15em] marker:text-muted-foreground">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="list-outside list-decimal space-y-2 ps-[1.4em] marker:text-muted-foreground marker:tabular-nums">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="ps-[0.2em]">{children}</li>,
  h2: ({ children, id, node }) => (
    <h2 id={id} className="group scroll-mt-28 font-luxe text-[1.75em] leading-[1.15] font-light text-balance text-ink">
      {children}
      <HeadingAnchor id={id} words={wordsOf(node?.children)} />
    </h2>
  ),
  h3: ({ children, id, node }) => (
    <h3 id={id} className="group scroll-mt-28 text-[1.05em] leading-snug font-medium text-balance text-foreground">
      {children}
      <HeadingAnchor id={id} words={wordsOf(node?.children)} />
    </h3>
  ),
};

type Props = {
  text: string;
  className?: string;
  /** A long reading page (privacy, terms): `##` and `###` headings with ids, and hanging lists. Off everywhere else. */
  document?: boolean;
};

/**
 * A text written in Mission Control as Markdown (the home body, the footer
 * note): paragraphs, bold, italic, links and lists, in the surrounding type.
 * No HTML is ever rendered and links only lead to store pages, https addresses
 * or email addresses. Mission Control's preview uses the same rules.
 */
export function Markdown({ text, className, document = false }: Props) {
  if (!text.trim()) return null;
  return (
    <div className={cn("[&>*+*]:mt-[0.85em]", className)}>
      <ReactMarkdown
        allowedElements={document ? DOCUMENT_ELEMENTS : TEXT_ELEMENTS}
        unwrapDisallowed
        urlTransform={(url) => safeHref(url)}
        rehypePlugins={document ? [rawAsText, [rehypeSanitize, DOCUMENT_SCHEMA], headingIds] : [rawAsText, [rehypeSanitize, SCHEMA]]}
        components={document ? DOCUMENT_COMPONENTS : COMPONENTS}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

/** A one line text from Mission Control (an eyebrow), bold and italic only. */
export function MarkdownLine({ text }: { text: string }) {
  const words = lineWords(text);
  return words.map((w, i) => (
    <span key={i}>
      <WordRuns word={w} />
      {i < words.length - 1 ? " " : null}
    </span>
  ));
}
