import { describe, expect, it } from "vitest";

import { dayIdIsToday, istDate, newDayId, randomId, secondsToIstMidnight, VISITOR_ID } from "./ids";

describe("IST days", () => {
  it("names the date in IST, which turns over at 6:30 PM UTC", () => {
    expect(istDate(new Date("2026-11-15T18:29:59Z"))).toBe("2026-11-15");
    expect(istDate(new Date("2026-11-15T18:30:00Z"))).toBe("2026-11-16");
  });
  it("counts the seconds to the next midnight in IST", () => {
    expect(secondsToIstMidnight(new Date("2026-11-15T18:29:00Z"))).toBe(60);
    expect(secondsToIstMidnight(new Date("2026-11-15T18:30:00Z"))).toBe(86_400);
  });
});

describe("numbers", () => {
  it("makes visitor numbers the store API accepts, a new one each time", () => {
    const id = randomId();
    expect(id).toMatch(VISITOR_ID);
    expect(randomId()).not.toBe(id);
  });
  it("keeps a day number only on its own day", () => {
    const now = new Date("2026-11-15T10:00:00Z");
    const day = newDayId(now);
    expect(day).toMatch(/^2026-11-15\.[A-Za-z0-9_-]{16}$/);
    expect(dayIdIsToday(day, now)).toBe(true);
    expect(dayIdIsToday(day, new Date("2026-11-16T10:00:00Z"))).toBe(false);
    expect(dayIdIsToday(undefined, now)).toBe(false);
    expect(dayIdIsToday("2026-11-15.short", now)).toBe(false);
  });
});
