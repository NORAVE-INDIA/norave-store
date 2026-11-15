import { describe, expect, it } from "vitest";

import { documentHeadings, headingSlug, idMaker, updatedLabel } from "./document";

describe("headingSlug and idMaker", () => {
  it("makes an address part from the words", () => {
    expect(headingSlug("Your rights")).toBe("your-rights");
    expect(headingSlug("  Who we share it with?  ")).toBe("who-we-share-it-with");
    expect(headingSlug("Café & crème")).toBe("cafe-creme");
    expect(headingSlug("!!!")).toBe("part");
  });

  it("numbers repeats in page order", () => {
    const next = idMaker();
    expect([next("Contact"), next("Contact"), next("Other"), next("Contact")]).toEqual(["contact", "contact-2", "other", "contact-3"]);
  });
});

describe("documentHeadings", () => {
  it("lists the ## and ### headings with their ids, skipping # and code", () => {
    const body = "# Title\n\nIntro\n\n## What we **keep**\n\n```\n## not a heading\n```\n\n### [Phone](/x) numbers\n\nUnderlined\n----------\n\n## What we keep";
    expect(documentHeadings(body)).toEqual([
      { id: "what-we-keep", text: "What we keep", level: 2 },
      { id: "phone-numbers", text: "Phone numbers", level: 3 },
      { id: "underlined", text: "Underlined", level: 2 },
      { id: "what-we-keep-2", text: "What we keep", level: 2 },
    ]);
  });

  it("is empty for a body without headings", () => {
    expect(documentHeadings("Just words.")).toEqual([]);
  });
});

describe("updatedLabel", () => {
  it("writes the day the rules' way, with no time zone shift", () => {
    expect(updatedLabel("2026-11-16")).toBe("16 Nov 2026");
    expect(updatedLabel("2027-01-01")).toBe("1 Jan 2027");
  });

  it("is empty for anything that is not a day", () => {
    for (const bad of ["", "16 Nov 2026", "2026-13-01", "2026-11-00"]) expect(updatedLabel(bad)).toBe("");
  });
});

describe("heading ids never clash", () => {
  it("counts up until an id is free", () => {
    const next = idMaker();
    expect([next("Contact"), next("Contact"), next("Contact 2")]).toEqual(["contact", "contact-2", "contact-2-2"]);
  });
  it("never takes the page's own main id", () => {
    const next = idMaker();
    expect(next("Main")).toBe("main-2");
  });
  it("never takes the id of a rail that can share the page", () => {
    const next = idMaker();
    expect([next("Trending heading"), next("Trending caption"), next("Clothing rail heading")]).toEqual([
      "trending-heading-2",
      "trending-caption-2",
      "clothing-rail-heading-2",
    ]);
  });
  it("lists nested headings in page order, so the contents and the page agree", () => {
    const hs = documentHeadings("- ## Contact\n\n## Contact\n\nWords");
    expect(hs.map((h) => h.id)).toEqual(["contact", "contact-2"]);
  });
});
