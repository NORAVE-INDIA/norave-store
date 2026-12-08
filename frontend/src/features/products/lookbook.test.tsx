import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Look } from "@/lib/api/products";
import { fixtureImage } from "@/test/fixtures";

import { Lookbook } from "./lookbook";

const looks: Look[] = [
  { id: "look-1", title: "", image: fixtureImage({ alt: "Model in the hat" }), pieces: [] },
  { id: "look-2", title: "", image: fixtureImage({ alt: "Model in the hat and belt" }), pieces: [{ slug: "west-belt", name: "West Belt", price_paise: 149900, mrp_paise: 199900, image: fixtureImage(), x: 0.5, y: 0.5 }] },
  { id: "look-3", title: "", image: fixtureImage({ alt: "Model walking" }), pieces: [] },
];

describe("Lookbook", () => {
  it("renders nothing without looks", () => {
    const { container } = render(<Lookbook looks={[]} name="Test Hat" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("walks through the looks with the arrows and shows the pieces of the active look", () => {
    render(<Lookbook looks={looks} name="Test Hat" />);
    expect(screen.getByText("Look 1 of 3")).toBeInTheDocument();
    expect(screen.queryByText("West Belt")).toBeNull();
    expect(screen.getByRole("button", { name: "Previous look" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Next look" }));
    expect(screen.getByText("Look 2 of 3")).toBeInTheDocument();
    expect(screen.getByText("West Belt")).toBeInTheDocument();
    expect(screen.getByText("₹1,499")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Shop the look" })).toHaveAttribute("href", "/products/west-belt");
  });

  it("keeps the same lines under the number on every look, so the arrows never move", () => {
    const mixed = [looks[0], { ...looks[1], title: "Dusk" }];
    render(<Lookbook looks={mixed} name="Test Hat" />);
    // The lines under "Look 01": the number, the title room and the Shop the look room, whatever this look has.
    const lines = () => [...screen.getByText(/^Look \d of 2$/).closest("p")!.parentElement!.children].map((c) => c.tagName).join(" ");
    const first = lines();
    fireEvent.click(screen.getByRole("button", { name: "Next look" }));
    expect(screen.getByText("Dusk")).toBeInTheDocument();
    expect(lines()).toBe(first);
  });

  it("moves with the arrow keys, Home and End", () => {
    render(<Lookbook looks={looks} name="Test Hat" />);
    const stage = screen.getByRole("group", { name: "Test Hat lookbook" });
    fireEvent.keyDown(stage, { key: "End" });
    expect(screen.getByText("Look 3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next look" })).toBeDisabled();
    fireEvent.keyDown(stage, { key: "ArrowLeft" });
    expect(screen.getByText("Look 2 of 3")).toBeInTheDocument();
    fireEvent.keyDown(stage, { key: "Home" });
    expect(screen.getByText("Look 1 of 3")).toBeInTheDocument();
  });

  it("gives the section a real heading and its pieces a sub heading, so the page has an outline", () => {
    render(<Lookbook looks={looks} name="Test Hat" />);
    fireEvent.click(screen.getByRole("button", { name: "Next look" }));
    expect(screen.getByRole("heading", { level: 2, name: "Lookbook" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "In this look" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Lookbook" })).toBeInTheDocument();
  });

  it("opens a piece's pin card when the piece in the list is pointed at or focused, and marks the piece", async () => {
    render(<Lookbook looks={looks} name="Test Hat" />);
    fireEvent.click(screen.getByRole("button", { name: "Next look" }));
    const inList = within(screen.getByRole("list", { name: "Pieces in look 2" })).getByRole("link", { name: /West Belt/ });
    // The pin card adds one more "West Belt" once it opens, and takes it away when it closes.
    const before = screen.getAllByText("West Belt").length;
    fireEvent.focus(inList);
    expect(screen.getAllByText("West Belt")).toHaveLength(before + 1);
    expect(inList).toHaveAttribute("data-marked", "true");
    fireEvent.blur(inList);
    // The card leaves with a short fade, so it is gone a moment later.
    await waitFor(() => expect(screen.getAllByText("West Belt")).toHaveLength(before));
    expect(inList).not.toHaveAttribute("data-marked");
  });

  it("marks the piece in the list when its pin is pointed at", () => {
    render(<Lookbook looks={looks} name="Test Hat" />);
    fireEvent.click(screen.getByRole("button", { name: "Next look" }));
    const pin = screen.getByRole("link", { name: "West Belt, ₹1,499" });
    fireEvent.pointerEnter(pin, { pointerType: "mouse" });
    expect(within(screen.getByRole("list", { name: "Pieces in look 2" })).getByRole("link", { name: /West Belt/ })).toHaveAttribute("data-marked", "true");
  });
});
