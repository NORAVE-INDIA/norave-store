import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Wordmark } from "./wordmark";

describe("wordmark", () => {
  // The heading font picked in Mission Control changes headings, never the logo.
  it("draws the name in the wordmark font, not the heading font", () => {
    render(<Wordmark name="NORAVE" tagline="Western couture" />);
    const name = screen.getByText("NORAVE");
    expect(name).toHaveClass("font-wordmark");
    expect(name).not.toHaveClass("font-display");
  });
});
