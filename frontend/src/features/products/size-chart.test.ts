import { describe, expect, it } from "vitest";

import { findFit, inputMeasure, measures, pairedUnits, readCell, readTyped, shownColumns } from "./size-chart";

const hats = {
  columns: ["Hat size", "Head (cm)", "Head (in)"],
  rows: [
    ["7", "56", "22"],
    ["7 1/8", "57", "22 3/8"],
    ["7 1/4", "58", "22 3/4"],
  ],
};
const belts = { columns: ["Belt size", "Waist (in)"], rows: [["32", "28-30"], ["34", "31-32"], ["36", "33-34"]] };

describe("reading a size chart", () => {
  it("reads whole numbers, fractions, decimals and ranges", () => {
    expect(readCell("7 1/4")).toEqual([7.25, 7.25]);
    expect(readCell("24.5")).toEqual([24.5, 24.5]);
    expect(readCell("32-34")).toEqual([32, 34]);
    expect(readCell("3/4")).toEqual([0.75, 0.75]);
    expect(readCell("M")).toBeNull();
    expect(readCell("")).toBeNull();
  });

  it("finds the measurement columns and the unit switch", () => {
    expect(measures(hats).map((m) => [m.name, m.unit])).toEqual([["Head", "cm"], ["Head", "in"]]);
    expect(pairedUnits(hats)).toEqual(["cm", "in"]);
    expect(pairedUnits(belts)).toEqual([]);
    expect(shownColumns(hats, "cm")).toEqual([0, 1]);
    expect(shownColumns(hats, "in")).toEqual([0, 2]);
    expect(shownColumns(belts, "cm")).toEqual([0, 1]);
    expect(inputMeasure(belts, "cm")?.unit).toBe("in");
    // A measurement in one unit only never disappears when the other unit is chosen.
    const mixed = { columns: ["Size", "Chest (cm)", "Chest (in)", "Length (cm)"], rows: [["M", "100", "40", "70"]] };
    expect(shownColumns(mixed, "in")).toEqual([0, 2, 3]);
  });

  it("fits a measurement: exact, inside a range, between two sizes (larger), and off either end", () => {
    const cm = inputMeasure(hats, "cm")!;
    expect(findFit(hats, cm, 57)).toEqual({ row: 1, between: false, beyond: null });
    expect(findFit(hats, cm, 57.4)).toEqual({ row: 2, between: true, beyond: null });
    expect(findFit(hats, cm, 50)).toEqual({ row: 0, between: false, beyond: "small" });
    expect(findFit(hats, cm, 61)).toEqual({ row: 2, between: false, beyond: "large" });
    const waist = inputMeasure(belts, "in")!;
    expect(findFit(belts, waist, 31)?.row).toBe(1);
    expect(findFit(belts, waist, 0)).toBeNull();
  });

  it("reads what a shopper types", () => {
    expect(readTyped("57,5")).toBe(57.5);
    expect(readTyped(" 58 ")).toBe(58);
    expect(readTyped("58cm")).toBeNull();
  });
});
