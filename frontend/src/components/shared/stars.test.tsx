import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { StarPicker } from "./stars";

function Picker() {
  const [value, setValue] = useState(0);
  return <StarPicker value={value} onChange={setValue} />;
}

/** Each star's drawing: a star drawn again is one that pops, one kept is one that stays still. */
const drawings = (container: HTMLElement) => Array.from(container.querySelectorAll('[role="radiogroup"] svg'));

describe("choosing review stars", () => {
  it("draws again only the stars a choice newly fills", async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />);
    await user.click(screen.getByRole("radio", { name: "2 stars, fair" }));
    const two = drawings(container);
    await user.click(screen.getByRole("radio", { name: "3 stars, good" }));
    const three = drawings(container);
    expect(three[0]).toBe(two[0]);
    expect(three[1]).toBe(two[1]);
    expect(three[2]).not.toBe(two[2]);
  });

  it("pops the four new stars when going from one to five, and none when going down", async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />);
    await user.click(screen.getByRole("radio", { name: "1 star, poor" }));
    const one = drawings(container);
    await user.click(screen.getByRole("radio", { name: "5 stars, excellent" }));
    const five = drawings(container);
    expect(five[0]).toBe(one[0]);
    for (const n of [1, 2, 3, 4]) expect(five[n]).not.toBe(one[n]);
    await user.click(screen.getByRole("radio", { name: "2 stars, fair" }));
    const down = drawings(container);
    expect(down[0]).toBe(five[0]);
    expect(down[1]).toBe(five[1]);
  });

  it("says the chosen meaning", async () => {
    const user = userEvent.setup();
    render(<Picker />);
    expect(screen.getByText("Choose from one to five stars")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "4 stars, very good" }));
    expect(await screen.findByText("Very good")).toBeInTheDocument();
  });
});
