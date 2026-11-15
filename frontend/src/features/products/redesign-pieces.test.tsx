import { describe, expect, it } from "vitest";

import { largestSource, loupePosition } from "@/components/shared/floating-stage";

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

  it("points the loupe at the place under the finger, kept inside the photo", () => {
    expect(loupePosition(0, 0)).toBe("0.00% 0.00%");
    expect(loupePosition(0.5, 0.25)).toBe("50.00% 25.00%");
    expect(loupePosition(1.4, -0.2)).toBe("100.00% 0.00%");
  });

  it("reads the leather from the largest photo", () => {
    const image = {
      alt: "",
      width: 1280,
      height: 1600,
      sources: [
        { width: 320, src: "/a-320.webp" },
        { width: 1280, src: "/a-1280.webp" },
        { width: 640, src: "/a-640.webp" },
      ],
    };
    expect(largestSource(image)).toBe("/a-1280.webp");
    expect(largestSource({ ...image, sources: [] })).toBeNull();
  });
});
