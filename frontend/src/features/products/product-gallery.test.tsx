import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureImage } from "@/test/fixtures";

import { ProductGallery } from "./product-gallery";

describe("ProductGallery loading", () => {
  it("loads the first photo at once and at high priority in both the phone strip and the desktop view, never lazy", () => {
    const { container } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const firsts = [...container.querySelectorAll("img")].filter((i) => i.alt === "one");
    expect(firsts).toHaveLength(2);
    for (const img of firsts) {
      expect(img.getAttribute("loading")).not.toBe("lazy");
      expect(img.getAttribute("fetchpriority")).toBe("high");
    }
  });

  it("keeps later photos lazy", () => {
    const { container } = render(<ProductGallery name="Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    const second = [...container.querySelectorAll("img")].find((i) => i.alt === "two");
    expect(second?.getAttribute("loading")).toBe("lazy");
  });
});
