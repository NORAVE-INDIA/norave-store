import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { StarPicker, starLook } from "./stars";

function Picker() {
  const [value, setValue] = useState(0);
  return <StarPicker value={value} onChange={setValue} />;
}

/** Which stars (1 to 5) pop on the last choice. */
const popping = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[role="radiogroup"] label > span.flex'))
    .map((el, i) => (el.hasAttribute("data-pop") ? i + 1 : 0))
    .filter(Boolean);

const choose = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("radio", { name }));

describe("choosing review stars", () => {
  it("pops only the stars a choice newly fills on the way up", async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />);
    await choose(user, "2 stars, fair");
    expect(popping(container)).toEqual([1, 2]);
    await choose(user, "3 stars, good");
    expect(popping(container)).toEqual([3]);
    await choose(user, "1 star, poor");
    await choose(user, "5 stars, excellent");
    expect(popping(container)).toEqual([2, 3, 4, 5]);
  });

  it("pops the chosen star on the way down", async () => {
    const user = userEvent.setup();
    const { container } = render(<Picker />);
    await choose(user, "5 stars, excellent");
    await choose(user, "2 stars, fair");
    expect(popping(container)).toEqual([2]);
  });

  it("fills faintly the stars a pointer would add, and greys the ones it would let go", () => {
    // Nothing pointed at: filled up to the choice.
    expect(starLook(2, 5, null)).toContain("fill-current");
    expect(starLook(4, 3, null)).not.toContain("fill-current");
    // Five chosen, pointing at the second: three to five stay filled, in grey.
    expect(starLook(2, 5, 2)).not.toContain("text-muted-foreground");
    for (const n of [3, 4, 5]) expect(starLook(n, 5, 2)).toMatch(/fill-current.*text-muted-foreground/);
    // Two chosen, pointing at the fourth: three and four fill faintly.
    for (const n of [3, 4]) expect(starLook(n, 2, 4)).toMatch(/fill-current.*opacity-45/);
    expect(starLook(5, 2, 4)).not.toContain("fill-current");
    // A picker that cannot be used ignores the pointer.
    expect(starLook(4, 5, 2, true)).not.toContain("text-muted-foreground");
  });

  it("says the meaning of the star pointed at, then of the choice", async () => {
    const user = userEvent.setup();
    render(<Picker />);
    expect(screen.getByText("Choose from one to five stars")).toBeInTheDocument();
    await choose(user, "4 stars, very good");
    expect(await screen.findByText("Very good")).toBeInTheDocument();
  });
});
