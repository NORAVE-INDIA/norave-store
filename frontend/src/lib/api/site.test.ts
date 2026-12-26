import { describe, expect, it } from "vitest";

import { APP_WORDS } from "@/lib/app-words";
import { CHECKOUT_WORDS } from "@/lib/checkout-words";
import { FRAME_WORD_MAX, FRAME_WORDS } from "@/lib/frame-words";

import { siteSchema } from "./site";

const base = {
  brand: { name: "NORAVE", tagline: "" },
  announcement: null,
  nav: [],
  footer: { columns: [], social: [], note: "" },
  seo: { title: "NORAVE", title_template: "%s | NORAVE", description: "" },
  preview: false,
};

describe("siteSchema home", () => {
  it("still parses a site whose legacy home is empty (a home made only of sections)", () => {
    const r = siteSchema.safeParse({ ...base, home: { eyebrow: "", headline: "", body: "", cta: null } });
    expect(r.success).toBe(true);
  });

  it("keeps the words of a legacy home", () => {
    const r = siteSchema.parse({ ...base, home: { eyebrow: "New", headline: "Western wear", body: "", cta: null } });
    expect(r.home.headline).toBe("Western wear");
  });
});

describe("siteSchema checkout words", () => {
  const home = { eyebrow: "", headline: "", body: "", cta: null };
  it("uses the store's words when none are published, and keeps the ones that are", () => {
    for (const checkout of [undefined, null, {}, { lede: " ", closing: null }]) {
      expect(siteSchema.parse({ ...base, home, checkout }).checkout).toEqual(CHECKOUT_WORDS);
    }
    const r = siteSchema.parse({ ...base, home, checkout: { note2_title: "Free shipping", lede: 5 } });
    expect(r.checkout.note2_title).toBe("Free shipping");
    expect(r.checkout.lede).toBe(CHECKOUT_WORDS.lede);
    expect(siteSchema.parse({ ...base, home, checkout: { pay_line: "Cards and UPI." } }).checkout.pay_line).toBe("Cards and UPI.");
  });
});

describe("siteSchema frame words", () => {
  const home = { eyebrow: "", headline: "", body: "", cta: null };
  it("uses the store's words when none are published, keeps the ones that are and never a stray key", () => {
    for (const frame of [undefined, null, {}, { dock_bag: " ", search_label: null }]) {
      expect(siteSchema.parse({ ...base, home, frame }).frame).toEqual(FRAME_WORDS);
    }
    const r = siteSchema.parse({ ...base, home, frame: { dock_bag: " Basket ", search_placeholder: 7, other: "x" } });
    expect(r.frame).toEqual({ ...FRAME_WORDS, dock_bag: "Basket" });
    expect(siteSchema.parse({ ...base, home, frame: { search_placeholder: "a".repeat(90) } }).frame.search_placeholder).toHaveLength(FRAME_WORD_MAX);
  });
  it("lets the pre-order promise run to 120 characters while the other words keep their short limit (U6)", () => {
    const parse = (preorder_promise: string) => siteSchema.parse({ ...base, home, frame: { preorder_promise } }).frame.preorder_promise;
    expect(parse("a".repeat(120))).toHaveLength(120);
    expect(parse("a".repeat(150))).toHaveLength(120);
    expect(parse(" ")).toBe(FRAME_WORDS.preorder_promise);
  });
});

describe("siteSchema notify words", () => {
  const home = { eyebrow: "", headline: "", body: "", cta: null };
  it("uses the store's words when none are published", () => {
    for (const notify of [undefined, null, {}, { button: "", line: " ", done: null }]) {
      const r = siteSchema.parse({ ...base, home, notify });
      expect(r.notify).toEqual({
        button: "Tell me when it opens",
        line: "We use this only to tell you when it opens. Nothing else, and we remove it whenever you ask. You must be 18 or older. [How we keep your details](/pages/privacy).",
        done: "You are on the list. We will tell you when it opens.",
      });
    }
  });
  it("keeps the published words and fills only the missing ones", () => {
    const r = siteSchema.parse({ ...base, home, notify: { button: "Join the list" } });
    expect(r.notify.button).toBe("Join the list");
    expect(r.notify.done).toBe("You are on the list. We will tell you when it opens.");
  });
});

describe("siteSchema store design (Phase 19a)", () => {
  const home = { eyebrow: "", headline: "", body: "", cta: null };
  it("keeps the three positions and reads anything else, or nothing, as today's store", () => {
    for (const design of ["current", "team", "everyone"]) expect(siteSchema.parse({ ...base, home, design }).design).toBe(design);
    for (const design of [undefined, "", "v3", 1]) expect(siteSchema.parse({ ...base, home, design }).design).toBe("current");
  });
});

describe("siteSchema highlight (Phase 19b)", () => {
  const home = { eyebrow: "", headline: "", body: "", cta: null };
  it("reads red unless Mission Control picked the ink", () => {
    expect(siteSchema.parse({ ...base, home }).theme.accent).toBe("red");
    expect(siteSchema.parse({ ...base, home, theme: { greys: "warm" } }).theme.accent).toBe("red");
    expect(siteSchema.parse({ ...base, home, theme: { greys: "", accent: "ink" } }).theme.accent).toBe("ink");
    expect(siteSchema.parse({ ...base, home, theme: { greys: "", accent: "gold" } }).theme.accent).toBe("red");
  });
});

describe("siteSchema Home Screen app card", () => {
  const parse = (app: unknown) => siteSchema.parse({ ...base, home: { eyebrow: "", headline: "", body: "", cta: null }, app }).app;
  it("stays off with the store's own words unless Mission Control says on", () => {
    for (const app of [undefined, null, {}, "yes", { on: "true", words: null }, { on: false, words: { title: " " } }]) expect(parse(app)).toEqual({ on: false, words: APP_WORDS });
  });
  it("uses the words that are written and never a stray key", () => {
    expect(parse({ on: true, words: { title: " Close by ", price: "x", share: 7 } })).toEqual({ on: true, words: { ...APP_WORDS, title: "Close by" } });
  });
});
