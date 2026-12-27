import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Completed, Suggest } from "./suggest";

const found = vi.hoisted(() => ({ state: { status: "idle", result: null } as unknown }));
vi.mock("@/features/search/use-search", () => ({ useSearch: () => found.state }));
vi.mock("@/components/shared/product-image", () => ({ ProductImage: () => <span /> }));

const KEY = "norave.recent-searches";
// A row by what it shows: its words are split into bold and plain parts.
const row = (role: "button" | "link", text: string) => screen.queryAllByRole(role).find((el) => el.textContent === text);
const card = (name: string) => ({ slug: name.toLowerCase().replaceAll(" ", "-"), name, image: null });

beforeEach(() => {
  localStorage.clear();
  found.state = { status: "idle", result: null };
});

describe("Completed", () => {
  it("keeps the words typed quiet and sets the rest in bold", () => {
    const { container } = render(<Completed text="Ranch Felt Cowboy Hat" typed="felt" />);
    expect([...container.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["Ranch ", " Cowboy Hat"]);
    expect(container.textContent).toBe("Ranch Felt Cowboy Hat");
  });

  it("sets it all in bold when the words are not inside it", () => {
    const { container } = render(<Completed text="Boots" typed="hat" />);
    expect(container.querySelector("span")).toHaveClass("font-semibold");
  });
});

describe("Suggest", () => {
  const show = (text: string) => {
    const onSearch = vi.fn();
    const onFill = vi.fn();
    render(<Suggest text={text} onSearch={onSearch} onFill={onFill} />);
    return { onSearch, onFill };
  };

  it("puts this device's matching recent searches first, runs one on a tap, and removes one with its ×", () => {
    localStorage.setItem(KEY, JSON.stringify(["hat for men", "boots", "felt hat"]));
    found.state = { status: "done", result: { products: [card("Prairie Felt Hat")], collections: [], total: 1 } };
    const { onSearch } = show("hat");
    const rows = within(screen.getByRole("list", { name: "Suggestions" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual(["hat for men", "felt hat", "Prairie Felt Hat"]);
    fireEvent.click(row("button", "hat for men")!);
    expect(onSearch).toHaveBeenCalledWith("hat for men");
    fireEvent.click(screen.getByRole("button", { name: "Remove felt hat from recent searches" }));
    expect(row("button", "felt hat")).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(KEY) ?? "[]")).toEqual(["hat for men", "boots"]);
  });

  it("opens a piece or a collection from its row, and its ↖ puts its name in the field instead", () => {
    found.state = { status: "done", result: { products: [card("Ranch Felt Cowboy Hat")], collections: [{ slug: "hats", name: "Hats" }], total: 1 } };
    const { onFill } = show("ha");
    expect(row("link", "Ranch Felt Cowboy Hat")).toHaveAttribute("href", "/products/ranch-felt-cowboy-hat");
    expect(row("link", "Hats")).toHaveAttribute("href", "/collections/hats");
    fireEvent.click(screen.getByRole("button", { name: "Put Ranch Felt Cowboy Hat in the search" }));
    expect(onFill).toHaveBeenCalledWith("Ranch Felt Cowboy Hat");
  });

  it("never says nothing matches before the answer for these words is in, or while the mic still hears", () => {
    found.state = { status: "loading", result: { products: [], collections: [], total: 0 } };
    const { unmount } = render(<Suggest text="I want to buy a" onSearch={vi.fn()} onFill={vi.fn()} />);
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    expect(screen.getByRole("list", { name: "Searching" })).toBeInTheDocument();
    unmount();
    found.state = { status: "done", result: { products: [], collections: [], total: 0 } };
    render(<Suggest text="I want to buy a" onSearch={vi.fn()} onFill={vi.fn()} listening />);
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    expect(screen.getByRole("list", { name: "Searching" })).toBeInTheDocument();
  });

  it("says so when nothing matches", () => {
    found.state = { status: "done", result: { products: [], collections: [], total: 0 } };
    show("zzz");
    expect(screen.getByText("Nothing matches “zzz”. Try another word for it.")).toHaveAttribute("role", "status");
  });
});
