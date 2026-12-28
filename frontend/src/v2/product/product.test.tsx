import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { ProductDetail } from "@/features/products/product-detail";
import { FRAME_WORDS } from "@/lib/frame-words";
import { fixtureCard, fixtureImage, fixtureLook, fixtureProduct } from "@/test/fixtures";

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

describe("the promises under the purchase", () => {
  it("leaves out the size exchange on a piece that comes in one size", () => {
    const { unmount } = renderBag(<ProductDetail product={fixtureProduct()} dress={V2_PRODUCT} frame={FRAME_WORDS} />);
    expect(screen.getByText(FRAME_WORDS.promise_2)).toBeInTheDocument();
    unmount();
    const plain = fixtureProduct();
    renderBag(<ProductDetail product={{ ...plain, variants: plain.variants.map((v) => ({ ...v, size: "34" })) }} dress={V2_PRODUCT} frame={FRAME_WORDS} />);
    expect(screen.getByText(FRAME_WORDS.promise_1)).toBeInTheDocument();
    expect(screen.queryByText(FRAME_WORDS.promise_2)).toBeNull();
    expect(screen.getByText(FRAME_WORDS.promise_3)).toBeInTheDocument();
  });
});

describe("the new store's photos", () => {
  it("puts the heart and Share on the photo and a dot for each photo", () => {
    const { container } = renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    expect(screen.getAllByRole("button", { name: "Share Test Belt" }).length).toBeGreaterThan(0);
    // One dot row on a phone, a dot per photo, each in a slot a finger can slide along.
    expect(container.querySelectorAll(".touch-pan-y[aria-hidden] > span > span.rounded-full")).toHaveLength(2);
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

  it("follows a finger slid along the dots, and holds the dot while the photos glide there", async () => {
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    const { container } = renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage(), fixtureImage(), fixtureImage()]} />);
    const row = container.querySelector<HTMLElement>(".touch-pan-y[aria-hidden]")!;
    const list = screen.getAllByRole("list", { name: "Test Belt photos" })[0];
    // jsdom lays nothing out: each dot's slot is 28 wide from 0, and the photos' scroll is held by hand.
    [...row.children].forEach((d, i) => ((d as HTMLElement).getBoundingClientRect = () => ({ left: i * 28, width: 28 }) as DOMRect));
    let held = false;
    Object.assign(row, { setPointerCapture: () => (held = true), releasePointerCapture: () => (held = false), hasPointerCapture: () => held });
    const scrollTo = vi.fn();
    list.scrollTo = scrollTo as unknown as typeof list.scrollTo;
    const at = (left: number) => Object.defineProperty(list, "scrollLeft", { value: left, configurable: true });
    const lit = () => [...row.querySelectorAll("span.rounded-full")].findIndex((d) => d.className.includes("w-5"));
    const frame = () => act(() => new Promise((r) => setTimeout(r, 40)));

    fireEvent.pointerDown(row, { pointerId: 1, button: 0, clientX: 10 });
    fireEvent.pointerMove(row, { pointerId: 1, clientX: 70 });
    fireEvent.pointerUp(row, { pointerId: 1 });
    // The last photo: two along, 300 wide with 8 between.
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 616 }));
    expect(lit()).toBe(2);
    // Halfway through the glide the photos pass the middle one; the dot stays where the finger left it.
    at(308);
    fireEvent.scroll(list);
    await frame();
    expect(lit()).toBe(2);
    // A finger on the photos takes over: the dot follows the photos again.
    fireEvent.pointerDown(list);
    fireEvent.scroll(list);
    await frame();
    expect(lit()).toBe(1);
    width.mockRestore();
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
  const page = (slug: string, title: string) => ({ id: slug, slug, title, seo: { title: "", description: "" }, story: null, changed: "" });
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

describe("wear it with (U4)", () => {
  const withPairs = fixtureProduct({ collections: [{ slug: "boots", name: "Boots" }], pairs: [fixtureCard({ slug: "desert-hat", name: "Desert Hat" }), fixtureCard({ slug: "croc-belt", name: "Croc Belt" })] });

  it("shows the picked pieces in their order, above More from", () => {
    renderBag(<ProductDetail product={withPairs} more={[fixtureCard({ slug: "other-boot", name: "Other Boot" })]} dress={V2_PRODUCT} />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Wear it with")).toBeGreaterThan(-1);
    expect(headings.indexOf("Wear it with")).toBeLessThan(headings.indexOf("More from Boots"));
    const section = screen.getByRole("region", { name: "Wear it with" });
    const hrefs = within(section).getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs.filter((h) => h?.startsWith("/products/"))).toEqual(["/products/desert-hat", "/products/croc-belt"]);
  });

  it("shows nothing with no picks, and never in today's store", () => {
    const { unmount } = renderBag(<ProductDetail product={fixtureProduct()} dress={V2_PRODUCT} />);
    expect(screen.queryByRole("heading", { name: "Wear it with" })).toBeNull();
    unmount();
    renderBag(<ProductDetail product={withPairs} />);
    expect(screen.queryByRole("heading", { name: "Wear it with" })).toBeNull();
  });
});

describe("a piece worn in looks of both sides", () => {
  const looks = [fixtureLook({ id: "his", title: "His look" }), fixtureLook({ id: "cut", side: "women", title: "Her cut-out" }), fixtureLook({ id: "scene", side: "women", kind: "scene", title: "Her scene" })];
  const open = (side: "women" | null) => renderBag(<ProductDetail product={fixtureProduct({ made_for: side ?? "everyone", lookbook: looks })} dress={V2_PRODUCT} side={side} />);

  it("keeps every women's look, cut-out or scene, off the men's page of a piece for everyone", () => {
    open(null);
    const hers = screen.getByRole("heading", { name: "Worn in the Lookbook" }).closest("section");
    expect(hers).toHaveClass("hidden", "women:block");
    for (const title of ["Her cut-out", "Her scene"]) expect(within(hers as HTMLElement).getByRole("article", { name: title })).toBeInTheDocument();
    expect(screen.getAllByRole("article", { name: /^Her/ })).toHaveLength(2);
  });

  it("shows them at once on a women's piece", () => {
    open("women");
    expect(screen.getByRole("heading", { name: "Worn in the Lookbook" }).closest("section")).not.toHaveClass("hidden");
  });
});
