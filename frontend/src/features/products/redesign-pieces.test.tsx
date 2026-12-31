import { describe, expect, it } from "vitest";

import { pinPlace } from "./look-pin";
import { rowNumber } from "./lumina-list";

describe("redesign pieces", () => {
  it("numbers list rows with two digits", () => {
    expect(rowNumber(0)).toBe("01");
    expect(rowNumber(8)).toBe("09");
    expect(rowNumber(11)).toBe("12");
  });

  it("keeps a pin inside the photo whatever arrives", () => {
    expect(pinPlace(0.3)).toBe(0.3);
    expect(pinPlace(-1)).toBe(0);
    expect(pinPlace(4)).toBe(1);
    expect(pinPlace(undefined)).toBe(0.5);
    expect(pinPlace(Number.NaN)).toBe(0.5);
  });
});
