import { fireEvent, render, screen, waitForElementToBeRemoved, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureImage } from "@/test/fixtures";

import { HER_LOOK } from "../women/looks/her-look";
import { LookPins } from "./look-pins";

const pearl = (slug: string, name: string) => ({ piece: { slug, name, price_paise: 449900, mrp_paise: null, image: fixtureImage(), x: 0.6, y: 0.4 }, x: 0.6, y: 0.4, phone: 0.5 });

function show() {
  const { container } = render(<LookPins dress={HER_LOOK} pins={[pearl("pearl-band-hat", "Pearl Band Hat"), pearl("turquoise-stitch-boot", "Turquoise Stitch Boot")]} />);
  const [hat, boot] = container.querySelectorAll<HTMLElement>("a[data-piece]");
  return { hat, boot };
}

/** Presses it and says whether the browser was left to follow the link. */
const press = (el: HTMLElement, keys = {}) => {
  let followed = false;
  const last = (e: Event) => {
    followed = !e.defaultPrevented;
    e.preventDefault();
  };
  window.addEventListener("click", last, { once: true });
  fireEvent.click(el, keys);
  return followed;
};

describe("the pearls on a look", () => {
  it("opens the piece's card on the first press, and stays on the page", () => {
    const { hat } = show();
    expect(screen.queryByText("Pearl Band Hat")).not.toBeInTheDocument();
    expect(press(hat)).toBe(false);
    const card = screen.getByText("Pearl Band Hat").closest("a") as HTMLElement;
    expect(card).toHaveAttribute("href", "/products/pearl-band-hat");
    expect(within(card).getByText("₹4,499")).toBeInTheDocument();
  });

  it("goes to the piece through its card when the same pearl is pressed again", () => {
    const { hat } = show();
    press(hat);
    const card = screen.getByText("Pearl Band Hat").closest("a") as HTMLElement;
    let through = 0;
    card.addEventListener("click", () => through++);
    fireEvent.click(hat);
    expect(through).toBe(1);
  });

  it("changes cards for another pearl, and puts the card away on Escape or a press elsewhere", async () => {
    const { hat, boot } = show();
    press(hat);
    press(boot);
    expect(screen.getByText("Turquoise Stitch Boot")).toBeInTheDocument();
    await waitForElementToBeRemoved(() => screen.queryByText("Pearl Band Hat"));
    // The first card has only now left; the second press still goes through the one that is open.
    let through = 0;
    screen.getByText("Turquoise Stitch Boot").closest("a")?.addEventListener("click", () => through++);
    fireEvent.click(boot);
    expect(through).toBe(1);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitForElementToBeRemoved(() => screen.queryByText("Turquoise Stitch Boot"));
    press(hat);
    fireEvent.pointerDown(document.body);
    await waitForElementToBeRemoved(() => screen.queryByText("Pearl Band Hat"));
  });

  it("leaves a press with a key held to the browser, for a new tab", () => {
    const { hat } = show();
    press(hat, { metaKey: true });
    expect(screen.queryByText("Pearl Band Hat")).not.toBeInTheDocument();
  });
});
