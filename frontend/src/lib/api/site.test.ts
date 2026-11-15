import { describe, expect, it } from "vitest";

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
