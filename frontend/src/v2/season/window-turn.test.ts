import { describe, expect, it } from "vitest";

import { RISES_AT, turnAt } from "./window-turn";

describe("the window's turn at midnight (W5)", () => {
  it("is simply the new look when nothing turns", () => {
    expect(turnAt(null, 0)).toEqual({ old: 0, slip: 1, fresh: 1, wave: 0, done: true });
  });

  it("opens exactly as the Christmas window", () => {
    expect(turnAt("midnight", 0)).toEqual({ old: 1, slip: 0, fresh: 0, wave: 0, done: false });
  });

  it("puts the old lights out in three seconds, before any new one comes up", () => {
    expect(turnAt("midnight", 1.5).old).toBeCloseTo(0.5);
    expect(turnAt("midnight", 3)).toMatchObject({ old: 0, fresh: 0 });
    expect(turnAt("midnight", RISES_AT).fresh).toBe(0);
    expect(turnAt("midnight", RISES_AT + 0.1).fresh).toBeGreaterThan(0);
  });

  it("takes the ribbon off while only the lamp is lit", () => {
    expect(turnAt("midnight", 2.6).slip).toBe(0);
    expect(turnAt("midnight", RISES_AT).slip).toBe(1);
  });

  it("is over after eight seconds, as the New Year window", () => {
    expect(turnAt("midnight", 7.9).done).toBe(false);
    expect(turnAt("midnight", 8)).toEqual({ old: 0, slip: 1, fresh: 1, wave: 0, done: true });
    expect(turnAt("midnight", 600)).toEqual({ old: 0, slip: 1, fresh: 1, wave: 0, done: true });
  });

  it("runs a wave through lights that stay on, for a later visitor, in two and a half seconds", () => {
    expect(turnAt("wave", 0)).toEqual({ old: 0, slip: 1, fresh: 1, wave: 0, done: false });
    expect(turnAt("wave", 1.25)).toMatchObject({ fresh: 1, wave: 0.65 });
    expect(turnAt("wave", 2.5)).toEqual({ old: 0, slip: 1, fresh: 1, wave: 1.3, done: true });
  });
});
