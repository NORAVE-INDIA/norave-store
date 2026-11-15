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
    expect(loupeShift(0.5, 0.5, 400, 500, 2.4)).toBe("translate(-480.0px, -600.0px)");
    expect(loupeShift(0, 0, 400, 500, 2.4)).toBe("translate(0.0px, 0.0px)");
    expect(loupeShift(1.4, -0.2, 400, 500, 2)).toBe("translate(-800.0px, 0.0px)");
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

describe("loupe upscaler numbers", () => {
  it("never stretches a photo pixel over more than about two screen pixels", async () => {
    const { loupeZoom } = await import("@/lib/upscale/loupe-upscaler");
    // A 1280 wide photo in a 600 wide box on a retina screen: 2.4 times would stretch each pixel 2.25 times.
    expect(loupeZoom(600, 750, 1280, 1600, 2, 2.4)).toBeCloseTo(2.03, 2);
    // A large photo gets the full zoom, a tiny one never less than 1.5.
    expect(loupeZoom(600, 750, 3200, 4000, 2, 2.4)).toBe(2.4);
    expect(loupeZoom(600, 750, 400, 500, 2, 2.4)).toBe(1.5);
  });

  it("maps the point under the finger to the right photo pixel, with the photo cropped to fill the box", async () => {
    const { loupeFrame } = await import("@/lib/upscale/loupe-upscaler");
    // A square 1000 photo in a 400 by 500 box: shown 500 by 500, 50 cut off each side.
    const f = loupeFrame({ x: 0.5, y: 0.5, w: 400, h: 500, zoom: 2 }, 1000, 1000, 2);
    expect(f.center[0]).toBeCloseTo(500);
    expect(f.center[1]).toBeCloseTo(500);
    expect(f.step).toBeCloseTo(0.5);
    expect(f.box[0]).toBeCloseTo(100);
    expect(f.box[2]).toBeCloseTo(900);
  });
});
