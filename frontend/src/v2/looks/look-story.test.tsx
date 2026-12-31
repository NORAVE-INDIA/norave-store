import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { fixtureImage, fixtureLook } from "@/test/fixtures";

import { HerLook } from "../women/looks/her-look";
import { HisLook } from "./his-look";

const piece = (slug: string, name: string, x = 0.5, y = 0.4) => ({ slug, name, price_paise: 449900, mrp_paise: null, image: fixtureImage(), x, y });
const shot = (p: ReturnType<typeof piece> | null) => ({ image: fixtureImage({ alt: p?.name ?? "Her hands" }), focus: "50% 50%", piece: p });
const HAT = piece("pearl-band-hat", "Pearl Band Hat", 0.1);
const BOOT = piece("turquoise-stitch-boot", "Turquoise Stitch Boot", 0.6, 0.9);

describe("a look told whole", () => {
  const look = fixtureLook({ side: "women", kind: "scene", title: "The Long Lunch", line: "The coffee went cold an hour ago.", image: fixtureImage({ width: 1600, height: 900, alt: "" }), pieces: [HAT, BOOT], shots: [shot(null), shot(HAT), shot(null)] });

  it("names each piece once for a screen reader, with its price, and leaves the pearls out of the reading order", () => {
    render(<HerLook look={look} />);
    const told = within(screen.getByRole("article", { name: "The Long Lunch" }));
    expect(told.getByText("The coffee went cold an hour ago.")).toBeInTheDocument();
    expect(told.getAllByRole("link").map((l) => l.getAttribute("aria-label") ?? l.textContent)).toEqual(["Pearl Band Hat₹4,499", "Turquoise Stitch Boot₹4,499", "See Pearl Band Hat"]);
    // A photo with no words of its own is told by the look's title.
    expect(told.getByRole("img", { name: "The Long Lunch" })).toBeInTheDocument();
  });

  it("lights a pearl, its row and its closer photo together, and hides a pearl the phone's slice leaves out", () => {
    const { container } = render(<HerLook look={look} />);
    const hat = [...container.querySelectorAll('[data-piece="0"]')];
    expect(hat.map((e) => e.getAttribute("href"))).toEqual(Array(3).fill("/products/pearl-band-hat"));
    const [pearl] = hat;
    expect(pearl).toHaveClass("max-md:hidden");
    expect(container.querySelector('[aria-hidden] a[data-piece="1"]')).not.toHaveClass("max-md:hidden");
  });

  it("a look with no title, no line and nothing tagged is still a named picture", () => {
    render(<HerLook look={fixtureLook({ side: "women", kind: "scene", image: fixtureImage({ alt: "" }) })} />);
    expect(screen.getByRole("article", { name: "A look" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("his look has the same parts in his own dress, with nothing of hers", () => {
    const { container } = render(<HisLook look={{ ...look, side: "men" }} />);
    expect(screen.getByRole("article", { name: "The Long Lunch" })).toBeInTheDocument();
    expect(container.querySelectorAll(".concho")).toHaveLength(4); // two on the photo, two in the list
    expect(container.innerHTML).not.toMatch(/pearl |her-curve|italic/);
  });
});
