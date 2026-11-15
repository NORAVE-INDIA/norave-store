import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HeadingRise } from "./heading-rise";

describe("HeadingRise", () => {
  it("sends a heading that is not on the first screen whole, sharp and with every word visible", () => {
    const html = renderToStaticMarkup(<HeadingRise as="h2" text="Western wear made to be worn" />);
    expect(html).toContain("Western");
    expect(html).not.toMatch(/blur\(8px\)/);
    expect(html).not.toMatch(/opacity:\s*0[;"]/);
  });

  it("keeps the whole heading readable as one heading", () => {
    render(<HeadingRise as="h2" text="The House of Western Couture" />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("The House of Western Couture");
  });
});
