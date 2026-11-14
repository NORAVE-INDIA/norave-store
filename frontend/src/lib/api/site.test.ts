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
