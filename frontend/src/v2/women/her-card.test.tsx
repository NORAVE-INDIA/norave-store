import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { fixtureCard, fixtureImage } from "@/test/fixtures";

import { HerCard } from "./her-card";

vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: vi.fn() }) }));

const card = (over: Parameters<typeof fixtureCard>[0] = {}) => {
  render(
    <ul>
      <HerCard card={fixtureCard({ made_for: "women", ...over })} />
    </ul>,
    { wrapper: BagProvider },
  );
  return within(screen.getByRole("listitem"));
};

describe("a card on the women's side", () => {
  it("is one link to the piece, with its price and its button beside the link, not inside it", () => {
    const told = card();
    const link = told.getByRole("link", { name: /₹/ });
    expect(link).toHaveAttribute("href", "/products/test-belt");
    expect(within(link).getByRole("heading", { name: "Test Belt" })).toBeInTheDocument();
    expect(link).toHaveTextContent("₹");
    expect(within(link).queryByRole("button")).toBeNull();
    expect(told.getByRole("button", { name: "Add to bag, Test Belt" })).toBeInTheDocument();
    expect(told.queryByText("For everyone")).toBeNull();
  });

  it("says a piece is for everyone, and tells a photo without words by the piece's name", () => {
    const told = card({ made_for: "everyone", image: fixtureImage({ alt: "" }) });
    expect(told.getByText("For everyone")).toBeInTheDocument();
    expect(told.getByRole("img", { name: "Test Belt" })).toBeInTheDocument();
  });

  it("a sold out piece offers to tell her when it is back, never the bag", () => {
    const told = card({ stock: "sold_out" });
    expect(told.getByRole("button", { name: "Tell me when it is back, Test Belt" })).toBeInTheDocument();
    expect(told.queryByRole("button", { name: /Add to bag/ })).toBeNull();
  });

  it("without a photo yet it keeps its shape and its way to the piece", () => {
    const told = card({ image: null, hover_image: null });
    expect(told.queryByRole("img")).toBeNull();
    expect(told.getByRole("link", { name: /₹/ })).toHaveAttribute("href", "/products/test-belt");
  });
});
