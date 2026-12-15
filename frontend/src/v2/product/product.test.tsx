import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { ProductDetail } from "@/features/products/product-detail";
import { fixtureCard, fixtureImage, fixtureProduct } from "@/test/fixtures";

import { V2_PRODUCT } from "./dress";
import { V2Extras } from "./extras";
import { V2Gallery } from "./gallery";
import { V2ProductPurchase } from "./purchase";

// The card's button opens its page through the router when the piece cannot load.
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: () => {} }) }));

const renderBag = (ui: React.ReactElement) => render(ui, { wrapper: BagProvider });

/** An observer the test drives: report() says whether the watched button is on screen. */
function watchable() {
  let report: (onScreen: boolean) => void = () => {};
  class Watch {
    constructor(cb: IntersectionObserverCallback) {
      report = (onScreen) => cb([{ isIntersecting: onScreen } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("IntersectionObserver", Watch);
  return (onScreen: boolean) => act(() => report(onScreen));
}

afterEach(() => vi.unstubAllGlobals());

describe("the new store's purchase block", () => {
  it("shows the kit price with the percent off and the tax line, and leaves the heart to the photo", () => {
    renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    expect(screen.getByText("12% off")).toBeInTheDocument();
    expect(screen.getByText("Inclusive of all taxes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
  });

  it("never holds a bar at the foot of the screen over the piece's details, for any way of buying", () => {
    const report = watchable();
    const { container, unmount } = renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    report(false);
    expect(screen.getAllByRole("button", { name: "Add to bag" })).toHaveLength(1);
    expect(container.querySelector(".fixed")).toBeNull();
    unmount();
    const notify = renderBag(<V2ProductPurchase product={fixtureProduct({ sell_state: "notify" })} notifySlot={<input aria-label="Mobile number or email" />} />);
    report(false);
    expect(screen.queryByRole("button", { name: "Notify me" })).toBeNull();
    expect(notify.container.querySelector(".fixed")).toBeNull();
  });
});

describe("the way back from a piece", () => {
  it("goes through its collection, and is left out for a piece in none instead of a lone Home", () => {
    const { unmount } = renderBag(<ProductDetail product={fixtureProduct({ collections: [{ slug: "boots", name: "Boots" }] })} dress={V2_PRODUCT} />);
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect([...trail.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Home", "/"],
      ["Boots", "/collections/boots"],
    ]);
    unmount();
    renderBag(<ProductDetail product={fixtureProduct({ collections: [] })} dress={V2_PRODUCT} />);
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
  });
});

describe("the new store's photos", () => {
  it("puts the heart and Share on the photo and a dot for each photo", () => {
    const { container } = renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    expect(screen.getAllByRole("button", { name: "Share Test Belt" }).length).toBeGreaterThan(0);
    // One dot row on a phone, a dot per photo.
    expect(container.querySelectorAll("[aria-hidden] > span.rounded-full")).toHaveLength(2);
  });

  it("opens on the photo the page address names", () => {
    renderBag(<V2Gallery slug="test-belt" name="Test Belt" start={1} images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    expect(screen.getByRole("button", { name: "Show photo 2 of 2" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Show photo 1 of 2" })).toHaveAttribute("aria-current", "false");
  });

  it("starts the phone's swipes on that photo too", () => {
    const set = vi.fn();
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollLeft", "set").mockImplementation(set);
    renderBag(<V2Gallery slug="test-belt" name="Test Belt" start={2} images={[fixtureImage(), fixtureImage(), fixtureImage()]} />);
    // Two photos along, each 300 wide with 8 between.
    expect(set).toHaveBeenCalledWith(616);
    width.mockRestore();
    scroll.mockRestore();
  });

  it("copies the link where the phone has no share sheet, and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, share: undefined, clipboard: { writeText } });
    renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage()]} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Share Test Belt" })[0]);
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getAllByRole("button", { name: "Link copied" }).length).toBeGreaterThan(0);
  });
});

describe("the new store's tabs under the purchase", () => {
  const page = (slug: string, title: string) => ({ id: slug, slug, title, seo: { title: "", description: "" } });
  const pages = [page("refunds", "Refund and cancellation"), page("shipping", "Shipping and delivery"), page("about", "About")];

  it("shows Details, Delivery and returns and Questions, every panel kept in the page for search engines", async () => {
    const product = fixtureProduct({ details: [{ label: "Material", value: "Full grain leather" }], questions: [{ question: "Does it stretch?", answer: "A little." }] });
    render(<V2Extras product={product} pages={pages} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Details", "Delivery and returns", "Questions"]);
    expect(screen.getByText("Does it stretch?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Delivery and returns" }));
    // A few short lines, then the store's own pages in full, by their own titles, shipping first.
    expect(screen.getByText("Pre-orders leave on the date shown")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Shipping and delivery", "/pages/shipping"],
      ["Refund and cancellation", "/pages/refunds"],
    ]);
  });

  it("leaves out a tab with nothing to say, and shows a lone one as a plain section", () => {
    render(<V2Extras product={fixtureProduct({ details: [{ label: "Material", value: "Full grain leather" }], questions: [] })} pages={[]} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("heading", { name: "Details" })).toBeInTheDocument();
  });
});

describe("more from the piece's collection", () => {
  const inBoots = fixtureProduct({ collections: [{ slug: "boots", name: "Boots" }] });
  const more = [fixtureCard({ slug: "other-boot", name: "Other Boot" })];

  it("shows the other pieces under the heading, with the way to the whole collection", () => {
    renderBag(<ProductDetail product={inBoots} more={more} dress={V2_PRODUCT} />);
    expect(screen.getByRole("heading", { level: 2, name: "More from Boots" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/collections/boots");
    const hrefs = screen.getAllByRole("link", { name: /Other Boot/ }).map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/products/other-boot");
  });

  it("shows nothing when the collection has no other piece, and never in today's store", () => {
    const { unmount } = renderBag(<ProductDetail product={inBoots} dress={V2_PRODUCT} />);
    expect(screen.queryByRole("heading", { name: /More from/ })).toBeNull();
    unmount();
    renderBag(<ProductDetail product={inBoots} more={more} />);
    expect(screen.queryByRole("heading", { name: /More from/ })).toBeNull();
  });
});
