import { describe, expect, it } from "vitest";

import { largestSource, loupeShift } from "@/components/shared/floating-stage";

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

  it("centres the loupe on the place under the finger, kept inside the photo", () => {
    // A 400 by 500 box zoomed 2.4 times is 960 by 1200, so its middle is 480 and 600 in.
    expect(loupeShift(0.5, 0.5, 400, 500)).toBe("translate(-480.0px, -600.0px)");
    expect(loupeShift(0, 0, 400, 500)).toBe("translate(0.0px, 0.0px)");
    expect(loupeShift(1.4, -0.2, 400, 500)).toBe("translate(-960.0px, 0.0px)");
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
