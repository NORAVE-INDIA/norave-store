import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SearchControls } from "./search-controls";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));

const controls = (q: string, offers = false) =>
  render(
    <SearchControls q={q} offers={offers}>
      <p>Results</p>
    </SearchControls>,
  );

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
});

describe("SearchControls", () => {
  it("turns Offers on for the same words", () => {
    controls("boot");
    fireEvent.click(screen.getByRole("button", { name: "Offers" }));
    expect(router.replace).toHaveBeenCalledWith("/search?q=boot&offers=1", { scroll: false });
  });

  it("keeps Offers on for new words, cleaned", () => {
    controls("boot", true);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the store" }), { target: { value: "  felt   hat " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(router.push).toHaveBeenCalledWith("/search?q=felt+hat&offers=1");
  });

  it("offers no Offers chip before any words", () => {
    controls("");
    expect(screen.queryByRole("button", { name: "Offers" })).toBeNull();
    expect(screen.getByText("Results")).toBeInTheDocument();
  });
});
