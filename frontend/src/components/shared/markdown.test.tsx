import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { lineWords, plainLine, safeHref } from "@/lib/markdown";

import { Markdown, MarkdownLine } from "./markdown";

describe("Markdown", () => {
  it("shows bold, italic, lists and paragraphs in the surrounding type", () => {
    const { container } = render(<Markdown text={"Made with **care**, worn *daily*.\n\n- Cowboy hats\n- Leather belts\n\n1. One\n2. Two"} />);
    expect(screen.getByText("care").tagName).toBe("STRONG");
    expect(screen.getByText("daily").tagName).toBe("EM");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Cowboy hats", "Leather belts", "One", "Two"]);
    expect(container.querySelectorAll("p")).toHaveLength(1);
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
