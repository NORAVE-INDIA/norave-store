import type { ElementContent, Root } from "hast";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { visit } from "unist-util-visit";

import { lineWords, safeHref, TEXT_ELEMENTS } from "@/lib/markdown";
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

type Props = { text: string; className?: string };

/**
 * A text written in Mission Control as Markdown (the home body, the footer
 * note): paragraphs, bold, italic, links and lists, in the surrounding type.
 * No HTML is ever rendered and links only lead to store pages, https addresses
 * or email addresses. Mission Control's preview uses the same rules.
 */
export function Markdown({ text, className }: Props) {
  if (!text.trim()) return null;
  return (
    <div className={cn("[&>*+*]:mt-[0.85em]", className)}>
      <ReactMarkdown
        allowedElements={TEXT_ELEMENTS}
        unwrapDisallowed
        urlTransform={(url) => safeHref(url)}
        rehypePlugins={[rawAsText, [rehypeSanitize, SCHEMA]]}
        components={COMPONENTS}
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
