import { render } from "@testing-library/react";
import { ArrowRight, Check, Lock, LogOut, ShoppingBag, X } from "lucide-react";
import { describe, expect, it } from "vitest";

import { ButtonIcon, iconFor, isWorking } from "./button-icon";

describe("iconFor", () => {
  it.each([
    ["Add to bag", ShoppingBag],
    ["Checkout", Lock],
    ["Yes, sign out everywhere", LogOut],
    ["Not now, thank you", X],
    ["Keep my order", Check],
    ["Keep shopping", ArrowRight],
    // Words written in Mission Control that the map does not know still get an icon.
    ["Shop the new hats", ArrowRight],
  ])("%s", (label, icon) => {
    expect(iconFor(label)).toBe(icon);
  });

  it("matches whole words only, so Shown is not Show", () => {
    expect(iconFor("Shown below")).toBe(ArrowRight);
  });
});

describe("isWorking", () => {
  it("reads the short -ing words a button says while it works", () => {
    expect(isWorking("Saving")).toBe(true);
    expect(isWorking("Opening payment")).toBe(true);
    expect(isWorking("Shopping for a gift this season")).toBe(false);
    expect(isWorking("Save")).toBe(false);
  });
});

describe("ButtonIcon", () => {
  it("keeps the icon it had while the words change to Adding", () => {
    const { container, rerender } = render(<ButtonIcon label="Add to bag" />);
    const before = container.querySelector("svg")?.getAttribute("class");
    rerender(<ButtonIcon label="Adding" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toBe(before);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
