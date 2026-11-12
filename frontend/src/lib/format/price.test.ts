import { describe, expect, it } from "vitest";

import { formatPrice, formatSaving } from "./price";

describe("formatPrice", () => {
  it("writes rupees with Indian grouping", () => {
    expect(formatPrice(349900)).toBe("Rs 3,499");
    expect(formatPrice(49900)).toBe("Rs 499");
    expect(formatPrice(10000000)).toBe("Rs 1,00,000");
  });
  it("keeps odd paise", () => {
    expect(formatPrice(49950)).toBe("Rs 499.50");
  });
});

describe("formatSaving", () => {
  it("shows the difference only when the struck price is higher", () => {
    expect(formatSaving(349900, 399900)).toBe("Save Rs 500");
    expect(formatSaving(349900, 349900)).toBeNull();
    expect(formatSaving(349900, null)).toBeNull();
  });
});
