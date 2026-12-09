import { describe, expect, it } from "vitest";

import type { Section } from "@/lib/api/sections";

import { sectionPlaces } from "./places";

const hero = (hat = false): Section => ({ id: "h", type: "hero", eyebrow: "", headline: "Hi", body: "", cta: null, hat });
const text: Section = { id: "t", type: "text", eyebrow: "", heading: "Words", body: "x", cta: null, align: "left" };
const photo: Section = { id: "p", type: "photo", image: "/media/a.jpg", alt: "", focus: "50% 50%", eyebrow: "", caption: "" };
const rail: Section = { id: "r", type: "trending" };
const looks: Section = { id: "l", type: "lookbook", heading: "" };

describe("sectionPlaces", () => {
  it("gives the page title to the first hero and the hat to the first hero with one", () => {
    const p = sectionPlaces([hero(), hero(true), hero(true)]);
    expect(p).toMatchObject({ title: 0, hat: 1, hero: 0 });
  });

  it("gives the page title to the first text section when there is no hero", () => {
    expect(sectionPlaces([photo, text, text]).title).toBe(1);
  });

  it("skips a text section without a heading when picking the title", () => {
    const bare: Section = { ...text, heading: "" };
    expect(sectionPlaces([bare, text]).title).toBe(1);
    expect(sectionPlaces([bare]).title).toBe(-1);
  });

  it("has no title place when nothing has a heading", () => {
    expect(sectionPlaces([photo, rail]).title).toBe(-1);
  });

  it("loads a photo at the top of the page first, and not one lower down", () => {
    expect(sectionPlaces([photo, text]).priorityPhoto).toBe(0);
    expect(sectionPlaces([text, photo]).priorityPhoto).toBe(-1);
    expect(sectionPlaces([hero(), photo]).priorityPhoto).toBe(-1);
  });

  it("loads the first look first only where the lookbook opens the page", () => {
    expect(sectionPlaces([looks, text]).lookbook).toBe(0);
    expect(sectionPlaces([text, looks]).lookbook).toBe(-1);
  });

  it("keeps the first trending rail", () => {
    expect(sectionPlaces([text, rail, rail]).rail).toBe(1);
  });
});
