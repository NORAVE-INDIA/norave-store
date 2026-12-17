import { describe, expect, it } from "vitest";

import { formatDay, formatInstantDay, formatOfferEnd, formatShortDay } from "./date";

describe("formatDay", () => {
  it("writes a day in words", () => {
    expect(formatDay("2026-11-30")).toBe("30 Nov 2026");
    expect(formatDay("2027-01-05")).toBe("5 Jan 2027");
  });
  it("leaves anything else as it was", () => {
    expect(formatDay("")).toBe("");
    expect(formatDay("2027-13-01")).toBe("2027-13-01");
  });
});

describe("formatInstantDay", () => {
  it("writes the day in IST", () => {
    expect(formatInstantDay("2026-11-17T10:00:00Z")).toBe("17 Nov 2026");
    // 7 PM UTC is already the next day in IST.
    expect(formatInstantDay("2026-11-17T19:00:00Z")).toBe("18 Nov 2026");
    expect(formatInstantDay("2026-09-02T00:00:00Z")).toBe("2 Sep 2026");
  });
  it("is empty for anything that is not a time", () => {
    expect(formatInstantDay("")).toBe("");
    expect(formatInstantDay("soon")).toBe("");
  });
});

describe("formatShortDay", () => {
  it("writes the weekday, the day and the month", () => {
    expect(formatShortDay("2026-11-25")).toBe("Wed 25 Nov");
    expect(formatShortDay("2026-12-02")).toBe("Wed 2 Dec");
  });
  it("leaves anything else as it was", () => {
    expect(formatShortDay("2026-13-02")).toBe("2026-13-02");
  });
});

describe("formatOfferEnd", () => {
  it("writes the day and the 12 hour time in IST", () => {
    expect(formatOfferEnd("2026-12-24T12:30:00Z")).toBe("24 Dec, 6:00 PM");
    expect(formatOfferEnd("2026-09-03T03:45:00Z")).toBe("3 Sep, 9:15 AM");
  });
  it("reads an end at midnight as the last whole day, with no time", () => {
    expect(formatOfferEnd("2026-12-24T18:30:00Z")).toBe("24 Dec");
  });
  it("is empty for anything that is not a time", () => {
    expect(formatOfferEnd("soon")).toBe("");
  });
});
