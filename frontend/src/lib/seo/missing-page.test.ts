import { describe, expect, it } from "vitest";

import { isMissingPage, pageToCheck, type ApiAnswer } from "./missing-page";

const answer = (status: number, body: unknown = {}): (() => Promise<ApiAnswer | null>) => async () => ({ status, body });
const contactBody = (email: string) => ({ contact: { email, phone: "", hours: "" } });

describe("pageToCheck", () => {
  it("picks product pages and the contact page only", () => {
    expect(pageToCheck("/products/leather-belt")).toEqual({ kind: "product", slug: "leather-belt" });
    expect(pageToCheck("/contact")).toEqual({ kind: "contact" });
    expect(pageToCheck("/contact/")).toEqual({ kind: "contact" });
    expect(pageToCheck("/")).toBeNull();
    expect(pageToCheck("/products")).toBeNull();
    expect(pageToCheck("/products/a/b")).toBeNull();
  });
  it("picks a content page by its slug", () => {
    expect(pageToCheck("/pages/our-story")).toEqual({ kind: "page", slug: "our-story" });
    expect(pageToCheck("/pages/our-story/")).toEqual({ kind: "page", slug: "our-story" });
    expect(pageToCheck("/pages")).toBeNull();
    expect(pageToCheck("/pages/a/b")).toBeNull();
  });
});

describe("isMissingPage for content pages", () => {
  it("asks the pages endpoint and is missing only on a 404", async () => {
    const paths: string[] = [];
    const ask = async (path: string) => {
      paths.push(path);
      return { status: 404, body: {} };
    };
    expect(await isMissingPage("/pages/nope", ask)).toBe(true);
    expect(paths).toEqual(["/v1/pages/nope"]);
  });
  it("is not missing for a published page", async () => {
    expect(await isMissingPage("/pages/real", answer(200, { slug: "real" }))).toBe(false);
  });
  it("an API error or outage is never a 404", async () => {
    expect(await isMissingPage("/pages/real", answer(500))).toBe(false);
    expect(await isMissingPage("/pages/real", answer(503))).toBe(false);
    expect(await isMissingPage("/pages/real", async () => null)).toBe(false);
  });
});

describe("isMissingPage", () => {
  it("is missing when the API says the product does not exist", async () => {
    expect(await isMissingPage("/products/nope", answer(404))).toBe(true);
  });
  it("is not missing for a real product", async () => {
    expect(await isMissingPage("/products/real", answer(200, { product: {} }))).toBe(false);
  });
  it("is not missing when the API is down, so the page can show its retry message", async () => {
    expect(await isMissingPage("/products/real", answer(503))).toBe(false);
    expect(await isMissingPage("/products/real", async () => null)).toBe(false);
  });
  it("contact is missing with no details published", async () => {
    expect(await isMissingPage("/contact", answer(200, contactBody("")))).toBe(true);
  });
  it("contact is missing before the site is published", async () => {
    expect(await isMissingPage("/contact", answer(404, { error: { code: "SITE_NOT_PUBLISHED" } }))).toBe(true);
  });
  it("contact is there with an email", async () => {
    expect(await isMissingPage("/contact", answer(200, contactBody("a@b.co")))).toBe(false);
  });
  it("contact stays when the API is down or answers oddly", async () => {
    expect(await isMissingPage("/contact", answer(500))).toBe(false);
    expect(await isMissingPage("/contact", answer(200, "junk"))).toBe(false);
  });
  it("other paths are never checked", async () => {
    expect(await isMissingPage("/", answer(404))).toBe(false);
  });
});

describe("isMissingPage for the women's pages", () => {
  const stories = (...sides: string[]) => answer(200, { pages: [{ slug: "help" }, ...sides.map((side) => ({ slug: side, story: { side } }))] });

  it.each([
    ["/women/journal", ["men"], true],
    ["/women/journal", ["men", "women"], false],
    ["/women/journal", ["everyone"], false],
    ["/journal", ["everyone"], false],
    ["/journal", [], true],
  ])("%s with stories for %j is missing: %s", async (path, sides, missing) => {
    expect(await isMissingPage(path, stories(...sides))).toBe(missing);
  });

  it.each([
    ["everyone", true],
    ["team", false],
    ["off", false],
  ])("with women's stories only and her side open to %s, his Journal is missing: %s", async (state, missing) => {
    const ask = async (path: string) => (path === "/v1/site" ? { status: 200, body: { women: { state } } } : { status: 200, body: { pages: [{ slug: "a", story: { side: "women" } }] } });
    expect(await isMissingPage("/journal", ask)).toBe(missing);
    expect(await isMissingPage("/journal", async (path) => (path === "/v1/site" ? null : ask(path)))).toBe(false);
  });

  it("a Lookbook is missing only with no look of its side, never in an outage", async () => {
    const hersOnly = async (path: string) => ({ status: 200, body: { looks: path === "/v1/looks?for=women" ? [{ id: "a" }] : [] } });
    expect([await isMissingPage("/lookbook", hersOnly), await isMissingPage("/women/lookbook", hersOnly)]).toEqual([true, false]);
    expect(await isMissingPage("/women/lookbook", answer(200, { looks: [] }))).toBe(true);
    expect(await isMissingPage("/women/lookbook", answer(200, { looks: [{ id: "a" }] }))).toBe(false);
    expect(await isMissingPage("/women/lookbook", answer(503))).toBe(false);
  });
});
