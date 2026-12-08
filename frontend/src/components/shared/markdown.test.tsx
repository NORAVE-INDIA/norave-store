import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { lineWords, linkEmails, plainLine, safeHref } from "@/lib/markdown";

import { Markdown, MarkdownLine } from "./markdown";

describe("Markdown", () => {
  it("shows bold, italic, lists and paragraphs in the surrounding type", () => {
    const { container } = render(<Markdown text={"Made with **care**, worn *daily*.\n\n- Cowboy hats\n- Leather belts\n\n1. One\n2. Two"} />);
    expect(screen.getByText("care").tagName).toBe("STRONG");
    expect(screen.getByText("daily").tagName).toBe("EM");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Cowboy hats", "Leather belts", "One", "Two"]);
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });

  it("makes a typed email address a link, once, and leaves linked ones alone", () => {
    const note = "Write to us at norave.india@gmail.com. © 2026 NORAVÉ";
    render(<Markdown text={linkEmails(note)} />);
    expect(screen.getByRole("link", { name: "norave.india@gmail.com" })).toHaveAttribute("href", "mailto:norave.india@gmail.com");
    expect(linkEmails("[us](mailto:a@b.co) and <c@d.co>")).toBe("[us](mailto:a@b.co) and <c@d.co>");
    expect(linkEmails("a@b.co")).toBe("<a@b.co>");
    expect(linkEmails("no address here")).toBe("no address here");
  });

  it("links store pages in place, opens outside pages in a new tab, and writes email links", () => {
    render(<Markdown text={"[Belts](/products/classic-leather-belt), [Instagram](https://www.instagram.com/norave.india) and <norave.india@gmail.com>"} />);
    expect(screen.getByRole("link", { name: "Belts" })).toHaveAttribute("href", "/products/classic-leather-belt");
    const out = screen.getByRole("link", { name: "Instagram (opens in a new tab)" });
    expect(out).toHaveAttribute("target", "_blank");
    expect(out).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "norave.india@gmail.com" })).toHaveAttribute("href", "mailto:norave.india@gmail.com");
  });

  it("shows pasted HTML and script as the plain words that were typed", () => {
    const { container } = render(<Markdown text={'Hello <script>alert(1)</script> <b onclick="x()">bold</b>'} />);
    expect(container.querySelector("script, b")).toBeNull();
    expect(container.textContent).toBe('Hello <script>alert(1)</script> <b onclick="x()">bold</b>');
  });

  it("keeps the words but drops links that could run code or leave for an unsafe address", () => {
    const { container } = render(<Markdown text={"[a](javascript:alert(1)) [b](//evil.test) [c](http://plain.test) [d](data:text/html,x)"} />);
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toBe("a b c d");
  });

  it("turns headings, quotes, code and pictures into plain words", () => {
    const { container } = render(<Markdown text={"# Big\n\n> quoted\n\n    code\n\n![a hat](https://x.test/h.png)"} />);
    expect(container.querySelector("h1, blockquote, pre, code, img")).toBeNull();
    expect(container.textContent).toContain("Big");
    expect(container.textContent).toContain("quoted");
  });

  it("shows nothing for an empty text", () => {
    const { container } = render(<Markdown text={"  \n "} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a Mission Control line", () => {
  it("keeps bold and italic words, even part of a word", () => {
    const words = lineWords("The House of *Western* **Cou**ture");
    expect(plainLine(words)).toBe("The House of Western Couture");
    expect(words[3]).toEqual([{ text: "Western", strong: false, em: true }]);
    expect(words[4]).toEqual([
      { text: "Cou", strong: true, em: false },
      { text: "ture", strong: false, em: false },
    ]);
  });

  it("reads plain text exactly as before, HTML included", () => {
    expect(plainLine(lineWords("Western wear,  made <b>well</b>"))).toBe("Western wear, made <b>well</b>");
    render(
      <p>
        <MarkdownLine text="New *season*" />
      </p>,
    );
    expect(screen.getByText("season").tagName).toBe("EM");
  });
});

describe("safeHref", () => {
  it.each([
    ["/products/belt", "/products/belt"],
    ["https://www.instagram.com/norave.india", "https://www.instagram.com/norave.india"],
    ["mailto:norave.india@gmail.com", "mailto:norave.india@gmail.com"],
    ["//evil.test", ""],
    ["/\\evil.test", ""],
    ["/\t/evil.test", ""],
    ["/\n/evil.test", ""],
    ["http://plain.test", ""],
    ["javascript:alert(1)", ""],
    ["mailto:a@b.test?bcc=c@d.test", ""],
  ])("%s", (url, want) => expect(safeHref(url)).toBe(want));
});

describe("Markdown documents", () => {
  const body = "Intro.\n\n# Not a title\n\n## What we keep\n\nWords.\n\n### Phone numbers\n\nMore.\n\n## What we keep\n\nAgain.";

  it("refuses headings everywhere but a document, as before", () => {
    const { container } = render(<Markdown text={body} />);
    expect(container.querySelector("h1, h2, h3")).toBeNull();
    expect(container.textContent).toContain("What we keep");
  });

  it("shows h2 and h3 in a document, never h1, with ids the contents list uses", () => {
    const { container } = render(<Markdown document text={body} />);
    expect(container.querySelector("h1")).toBeNull();
    expect([...container.querySelectorAll("h2")].map((h) => h.id)).toEqual(["what-we-keep", "what-we-keep-2"]);
    expect(container.querySelector("h3")?.id).toBe("phone-numbers");
    expect(screen.getByRole("link", { name: "Link to Phone numbers" })).toHaveAttribute("href", "#phone-numbers");
  });

  it("never keeps an id typed into the words", () => {
    const { container } = render(<Markdown document text={'## Hello <a id="x">there</a>'} />);
    expect(container.querySelector("#x")).toBeNull();
    expect(container.querySelector("h2")?.id).toBe("hello-a-id-x-there-a");
  });
});
