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

  it("holds Add to bag at the foot only while the page's own button is out of view", () => {
    const report = watchable();
    renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    expect(screen.getAllByRole("button", { name: "Add to bag" })).toHaveLength(1);
    report(false);
    expect(screen.getAllByRole("button", { name: "Add to bag" })).toHaveLength(2);
  });

  it("never holds a sold out button at the foot", () => {
    const report = watchable();
    const gone = fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const, left: null }));
    renderBag(<V2ProductPurchase product={fixtureProduct({ stock: "sold_out", variants: gone })} />);
    report(false);
    expect(screen.getAllByRole("button", { name: "Sold out" })).toHaveLength(1);
  });
});

describe("the new store's photos", () => {
  it("puts the heart and Share on the photo and a dot for each photo", () => {
    const { container } = renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    expect(screen.getAllByRole("button", { name: "Share Test Belt" }).length).toBeGreaterThan(0);
    // One dot row on a phone, a dot per photo.
    expect(container.querySelectorAll("[aria-hidden] > span.rounded-full")).toHaveLength(2);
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

describe("Notify me held at the foot", () => {
  const notifyPiece = fixtureProduct({ sell_state: "notify" });
  const join = (
    <form>
      <input data-join-start aria-label="Mobile number or email" />
    </form>
  );

  it("brings the form into view and puts the cursor in it", async () => {
    const report = watchable();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderBag(<V2ProductPurchase product={notifyPiece} notifySlot={join} />);
    expect(screen.queryByRole("button", { name: "Notify me" })).toBeNull();
    report(false);
    await userEvent.click(screen.getByRole("button", { name: "Notify me" }));
    expect(scroll).toHaveBeenCalled();
    expect(screen.getByLabelText("Mobile number or email")).toHaveFocus();
  });

  it("stays away once there is nothing left to start", () => {
    const report = watchable();
    renderBag(<V2ProductPurchase product={notifyPiece} notifySlot={<p>You are on the list.</p>} />);
    report(false);
    expect(screen.queryByRole("button", { name: "Notify me" })).toBeNull();
  });
});
