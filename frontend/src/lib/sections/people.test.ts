import { describe, expect, it } from "vitest";

import type { Section } from "@/lib/api/sections";

import { groupPeople, initials } from "./people";

const person = (id: string, heading: string): Section => ({ type: "person", id, heading, eyebrow: "Partner", body: "", image: "", alt: "", focus: "50% 50%" });
const text = (id: string): Section => ({ type: "text", id, eyebrow: "", heading: "The partners", body: "x", cta: null, align: "center" }) as Section;

describe("groupPeople", () => {
  it("draws people next to each other as one grid, keeping the page order and each block's place", () => {
    const blocks = groupPeople([text("t1"), person("a", "Harman Dhindsa"), person("b", "Simran Dhindsa"), person("c", "Akashdeep Singh")]);
    expect(blocks.map((b) => b.kind)).toEqual(["one", "people"]);
    expect(blocks[1]).toMatchObject({ kind: "people", index: 1 });
    expect(blocks[1].kind === "people" && blocks[1].people.map((p) => p.heading)).toEqual(["Harman Dhindsa", "Simran Dhindsa", "Akashdeep Singh"]);
  });

  it("makes two grids when something sits between two runs of people", () => {
    const blocks = groupPeople([person("a", "A"), text("t1"), person("b", "B"), person("c", "C")]);
    expect(blocks.map((b) => `${b.kind}@${b.index}`)).toEqual(["people@0", "one@1", "people@2"]);
  });
});

describe("initials", () => {
  it.each([
    ["Simran Dhindsa", "SD"],
    ["Akashdeep Singh", "AS"],
    ["Harman", "H"],
    ["  **Harman**  Dhindsa ", "HD"],
    ["Ana María de la Cruz", "AC"],
    ["", ""],
  ])("%j gives %j", (name, want) => {
    expect(initials(name)).toBe(want);
  });
});
