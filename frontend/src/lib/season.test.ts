import { describe, expect, it } from "vitest";

import { seasonSchema } from "./api/season";
import { lookAt, looksOf, nextChange, previewLook } from "./season";
import { CHRISTMAS_WORDS, NEW_YEAR_WORDS } from "./season-words";

const t = (iso: string) => Date.parse(iso);
const DATES = {
  christmas: { from: "2026-12-19T18:30:00Z", to: "2026-12-31T18:29:00Z" },
  new_year: { from: "2026-12-31T18:30:00Z", to: "2027-01-10T18:29:00Z" },
};
const byDates = seasonSchema.parse({ look: "dates", ...DATES });

describe("the season (W2)", () => {
  it("is the everyday store when missing, odd or unknown, and never breaks the page", () => {
    for (const raw of [undefined, null, 5, {}, { look: "easter" }, { look: "dates", christmas: { from: "soon", to: "later" }, new_year: 3 }]) {
      const s = seasonSchema.parse(raw);
      expect(lookAt(s, t("2026-12-26T00:00:00Z"))).toBe("off");
      expect(nextChange(s, 0)).toBeNull();
    }
  });

  it("never lets one odd field turn a season off, or empty words reach a shopper (W3)", () => {
    const s = seasonSchema.parse({ look: "christmas", strength: "loud", where: { home: "no" }, ledge: 4, evening: "yes", words: { christmas: { headline: "  ", line: "Come in.", button: 7 }, new_year: null } });
    expect(s).toMatchObject({ look: "christmas", strength: "full", where: { home: true, rail: true, product: true, buttons: true, header: true }, ledge: "", evening: false });
    expect(s.words).toEqual({ christmas: { ...CHRISTMAS_WORDS, line: "Come in." }, new_year: NEW_YEAR_WORDS });
    expect(seasonSchema.parse([])).toMatchObject({ look: "off", evening: false, words: { christmas: CHRISTMAS_WORDS, new_year: NEW_YEAR_WORDS } });
  });

  it("keeps what Mission Control set", () => {
    expect(seasonSchema.parse({ look: "new_year", strength: "quiet", where: { home: false, buttons: false, rail: "yes" }, ledge: "black-croc-leather-belt", evening: true })).toMatchObject({ strength: "quiet", where: { home: false, rail: true, product: true, buttons: false, header: true }, ledge: "black-croc-leather-belt", evening: true });
  });

  it("lists the looks it can show, so only their words are sent", () => {
    expect(looksOf(byDates)).toEqual(["christmas", "new_year"]);
    expect(looksOf(seasonSchema.parse({ look: "new_year", ...DATES }))).toEqual(["new_year"]);
    expect(looksOf(seasonSchema.parse(null))).toEqual([]);
  });

  it("takes only the two looks from a preview link", () => {
    expect(["christmas", "new_year", "off", "dates", undefined, ["christmas"]].map(previewLook)).toEqual(["christmas", "new_year", null, null, null, null]);
  });

  it("keeps a look put on by hand, whatever the dates say", () => {
    const s = seasonSchema.parse({ look: "new_year", ...DATES });
    expect(lookAt(s, t("2026-12-25T00:00:00Z"))).toBe("new_year");
    expect(nextChange(s, t("2026-12-25T00:00:00Z"))).toBeNull();
  });

  it.each([
    ["2026-12-19T18:29:59Z", "off", "2026-12-19T18:30:00Z"],
    ["2026-12-19T18:30:00Z", "christmas", "2026-12-31T18:30:00Z"],
    ["2026-12-31T18:29:59Z", "christmas", "2026-12-31T18:30:00Z"],
    ["2026-12-31T18:30:00Z", "new_year", "2027-01-10T18:30:00Z"],
    ["2027-01-10T18:30:00Z", "off", null],
  ])("at %s shows %s, and changes next at %s", (now, look, next) => {
    expect(lookAt(byDates, t(now))).toBe(look);
    expect(nextChange(byDates, t(now))).toBe(next && t(next));
  });
});
