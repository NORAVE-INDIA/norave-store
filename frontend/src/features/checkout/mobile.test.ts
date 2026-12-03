import { describe, expect, it } from "vitest";

import { mobileNote, shownMobile, typedMobile } from "./address-form";

describe("mobile number as typed", () => {
  it("keeps only the ten digits after +91, whatever was typed or pasted", () => {
    expect(typedMobile("98765 43210")).toBe("9876543210");
    expect(typedMobile("+91 98765-43210")).toBe("9876543210");
    expect(typedMobile("919876543210")).toBe("9876543210");
    expect(typedMobile("09876543210")).toBe("9876543210");
    expect(typedMobile("98765432109999")).toBe("9876543210");
    expect(typedMobile("abc98")).toBe("98");
    expect(typedMobile("")).toBe("");
  });

  it("says a number cannot start with 0 to 5, and nothing while it is fine", () => {
    expect(mobileNote("5")).toMatch(/starts with 6, 7, 8 or 9/);
    expect(mobileNote("9876")).toBe("");
    expect(mobileNote("")).toBe("");
  });
});

describe("mobile number as shown", () => {
  it("reads five and five, like the placeholder, and typing over the space keeps the digits", () => {
    expect(shownMobile("9876543210")).toBe("98765 43210");
    expect(shownMobile("987654")).toBe("98765 4");
    expect(shownMobile("98765")).toBe("98765");
    expect(typedMobile(shownMobile("9876543210"))).toBe("9876543210");
  });
});
