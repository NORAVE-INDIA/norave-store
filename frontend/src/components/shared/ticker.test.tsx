import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Ticker } from "./ticker";

describe("the band of names", () => {
  it("shows nothing without names", () => {
    const { container } = render(<Ticker items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a single name once and still, never twice in a row", () => {
    render(<Ticker items={["The Signature Leather Set"]} />);
    expect(screen.getAllByText("The Signature Leather Set")).toHaveLength(1);
  });

  it("loops two or more names, drawn twice so the loop has no seam, the copy hidden from screen readers", () => {
    const { container } = render(<Ticker items={["Hat", "Belt"]} />);
    expect(screen.getAllByText("Hat")).toHaveLength(2);
    expect(container.querySelectorAll('ul[aria-hidden="true"]')).toHaveLength(1);
  });
});
