import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { ProductDetail } from "@/features/products/product-detail";
import type { Product } from "@/lib/api/products";
import { type BagLine, totals } from "@/lib/api/bag";
import { FRAME_WORDS } from "@/lib/frame-words";
import { fixtureCard, fixtureImage, fixtureLook, fixtureProduct } from "@/test/fixtures";

import { V2_PRODUCT } from "./dress";
import { V2Extras } from "./extras";
import { V2Gallery } from "./gallery";
import { KeyFacts } from "./key-facts";
import { QuickPurchase, V2ProductPurchase } from "./purchase";

// The card's button opens its page through the router when the piece cannot load.
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push }) }));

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

  it("never holds anything at the foot of the screen, for any way of buying", () => {
    const report = watchable();
    const { unmount } = renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    report(false);
    for (const el of document.querySelectorAll(".fixed")) expect(el.className).not.toMatch(/bottom-/);
    unmount();
    renderBag(<V2ProductPurchase product={fixtureProduct({ sell_state: "notify" })} notifySlot={<input aria-label="Mobile number or email" />} />);
    report(false);
    expect(screen.queryByRole("button", { name: "Notify me" })).toBeNull();
    expect(document.querySelector(".fixed")).toBeNull();
  });
});

describe("the slim bar at the top once the page's own button has scrolled away", () => {
  const bar = () => screen.queryByRole("region", { name: "Test Belt" });

  it("holds the name, the price of the chosen size and the button, and rests when the page's own is back", async () => {
    const report = watchable();
    renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    report(true);
    expect(bar()).toBeNull();
    report(false);
    expect(bar()).toHaveTextContent("Test Belt₹3,499 · Size 32Add to bag");
    expect(bar()).not.toHaveAttribute("inert");
    await userEvent.click(screen.getByRole("radio", { name: "34" }));
    expect(bar()).toHaveTextContent("₹3,599 · Size 34");
    report(true);
    expect(bar()).toHaveAttribute("inert");
  });

  it("puts the chosen size in the bag, and says a refusal in the bar", async () => {
    const report = watchable();
    const f = vi.fn(async (path: string, init?: RequestInit) =>
      path === "/api/bag" && init?.method === "POST"
        ? new Response(JSON.stringify({ error: { message: "Only 2 are left in this size." } }), { status: 409 })
        : new Response("{}", { status: 404 }),
    );
    vi.stubGlobal("fetch", f);
    renderBag(<V2ProductPurchase product={fixtureProduct()} choice={{ size: "34" }} />);
    report(false);
    await userEvent.click(within(bar()!).getByRole("button", { name: "Add to bag" }));
    expect(await within(bar()!).findByText("Only 2 are left in this size.")).toBeInTheDocument();
    // Said aloud once, by the page's own button.
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(f.mock.calls.filter(([path]) => path === "/api/bag").map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ variant: "v2", quantity: 1 }]);
    // The refusal was for that size only.
    await userEvent.click(screen.getByRole("radio", { name: "32" }));
    expect(screen.queryByText("Only 2 are left in this size.")).toBeNull();
  });

  it("is one action with the page's button: a piece on its way cannot be added again from either", async () => {
    const report = watchable();
    vi.stubGlobal("fetch", vi.fn((path: string) => (path === "/api/bag" ? new Promise(() => {}) : Promise.resolve(new Response("{}")))));
    renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    report(false);
    await userEvent.click(within(bar()!).getByRole("button", { name: "Add to bag" }));
    expect(screen.getAllByRole("button", { name: "Adding" })).toHaveLength(2);
    for (const b of screen.getAllByRole("button", { name: "Adding" })) expect(b).toBeDisabled();
  });

  it("holds Reserve yours while a batch takes orders, and nothing for a sold out piece or in the quick sheet", () => {
    const report = watchable();
    const batch = { state: "taking", seats: 10, left: 4 } as unknown as Product["batch"];
    const pre = renderBag(<V2ProductPurchase product={fixtureProduct({ sell_state: "preorder", batch })} />);
    report(false);
    expect(within(bar()!).getByRole("button", { name: "Reserve yours" })).toBeEnabled();
    pre.unmount();
    const gone = fixtureProduct().variants.map((v) => ({ ...v, stock: "sold_out" as const }));
    const sold = renderBag(<V2ProductPurchase product={fixtureProduct({ stock: "sold_out", variants: gone })} />);
    report(false);
    expect(bar()).toBeNull();
    sold.unmount();
    renderBag(<QuickPurchase product={fixtureProduct()} />);
    report(false);
    expect(bar()).toBeNull();
  });
});

describe("Buy now", () => {
  const held = (over: Partial<BagLine> = {}): BagLine => ({
    id: "l1", slug: fixtureProduct().slug, name: "Test Belt", size: "34", other_sizes: true, colour: "", quantity: 1, max: 10, price_paise: 359900,
    mrp_paise: null, batch: null, price_added_paise: 359900, image: null, note: "", discount_paise: 0, ...over,
  });
  const store = (lines: BagLine[], refuse = "") => {
    const f = vi.fn(async (path: string, init?: RequestInit) => {
      if (path !== "/api/bag") return new Response("{}", { status: 404 });
      if (init?.method === "POST" && refuse) return new Response(JSON.stringify({ error: { message: refuse } }), { status: 409 });
      return new Response(JSON.stringify(totals(init?.method === "POST" ? [...lines, held()] : lines)));
    });
    vi.stubGlobal("fetch", f);
    return () => f.mock.calls.filter(([path, init]) => path === "/api/bag" && init?.method === "POST").length;
  };
  const buy = () => userEvent.click(screen.getByRole("button", { name: "Buy now" }));
  afterEach(() => {
    push.mockClear();
    document.cookie = "nv_bh=; max-age=0";
  });

  it("puts the chosen size in the bag and opens checkout, with the bag left closed", async () => {
    const added = store([]);
    renderBag(<V2ProductPurchase product={fixtureProduct()} choice={{ size: "34" }} />);
    await buy();
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/checkout"));
    expect(added()).toBe(1);
  });

  it("never adds a second of a piece the bag already holds, but does add another size or one that had gone", async () => {
    document.cookie = "nv_bh=1";
    for (const [line, times] of [[held(), 0], [held({ size: "32" }), 1], [held({ note: "gone" }), 1]] as const) {
      const added = store([line]);
      const { unmount } = renderBag(<V2ProductPurchase product={fixtureProduct()} choice={{ size: "34" }} />);
      await buy();
      await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(1));
      expect(added()).toBe(times);
      push.mockClear();
      unmount();
    }
  });

  it("stays on the page and says why when the store refuses", async () => {
    store([], "This size has just sold out.");
    renderBag(<V2ProductPurchase product={fixtureProduct()} />);
    await buy();
    expect(await screen.findByRole("alert")).toHaveTextContent("This size has just sold out.");
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Buy now" })).toBeEnabled();
  });

  it("is only for a piece ready to ship, on its own page", () => {
    const batch = { state: "taking", seats: 10, left: 4 } as unknown as Product["batch"];
    const pre = renderBag(<V2ProductPurchase product={fixtureProduct({ sell_state: "preorder", batch })} />);
    expect(screen.queryByRole("button", { name: "Buy now" })).toBeNull();
    pre.unmount();
    renderBag(<QuickPurchase product={fixtureProduct()} />);
    expect(screen.getByRole("button", { name: "Add to bag" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buy now" })).toBeNull();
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
  it("puts the heart and Share on the photo and a small photo for each photo, none for a lone one", () => {
    const { unmount } = renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    expect(screen.getAllByRole("button", { name: "Share Test Belt" }).length).toBeGreaterThan(0);
    // One row on a phone, one on a computer; only one of them is ever on show.
    expect(screen.getAllByRole("button", { name: /^Show photo/ })).toHaveLength(4);
    unmount();
    renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage()]} />);
    expect(screen.queryByRole("button", { name: /^Show photo/ })).toBeNull();
  });

  it("opens on the photo the page address names", () => {
    renderBag(<V2Gallery slug="test-belt" name="Test Belt" start={1} images={[fixtureImage({ alt: "one" }), fixtureImage({ alt: "two" })]} />);
    for (const small of screen.getAllByRole("button", { name: "Show photo 2 of 2" })) expect(small).toHaveAttribute("aria-current", "true");
    for (const small of screen.getAllByRole("button", { name: "Show photo 1 of 2" })) expect(small).toHaveAttribute("aria-current", "false");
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

  it("glides to the small photo tapped, keeps it lit on the way, and follows a finger on the photos again", async () => {
    const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300);
    renderBag(<V2Gallery slug="test-belt" name="Test Belt" images={[fixtureImage(), fixtureImage(), fixtureImage()]} />);
    const list = screen.getAllByRole("list", { name: "Test Belt photos" })[0];
    // The phone's row comes first in the page. jsdom lays nothing out, so the photos' scroll is held by hand.
    const small = (n: number) => screen.getAllByRole("button", { name: `Show photo ${n} of 3` })[0];
    const lit = () => [1, 2, 3].filter((n) => small(n).getAttribute("aria-current") === "true");
    const scrollTo = vi.fn();
    list.scrollTo = scrollTo as unknown as typeof list.scrollTo;
    const at = (left: number) => Object.defineProperty(list, "scrollLeft", { value: left, configurable: true });
    const frame = () => act(() => new Promise((r) => setTimeout(r, 40)));

    fireEvent.click(small(3));
    // The last photo: two along, 300 wide with 8 between.
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ left: 616 }));
    expect(lit()).toEqual([3]);
    // Halfway through the glide the photos pass the middle one; the one tapped stays lit.
    at(308);
    fireEvent.scroll(list);
    await frame();
    expect(lit()).toEqual([3]);
    // A finger on the photos takes over: the small photos follow them again.
    fireEvent.pointerDown(list);
    fireEvent.scroll(list);
    await frame();
    expect(lit()).toEqual([2]);
    // Tapped away and pulled straight back before it arrived: the photo in view is lit, not the one tapped.
    fireEvent.click(small(3));
    fireEvent.pointerDown(list);
    fireEvent.scroll(list);
    await frame();
    expect(lit()).toEqual([2]);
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

const facts = (n: number) => ["Leather", "Width", "Buckle", "Fit", "Care"].slice(0, n).map((label) => ({ label, value: `${label} words` }));

describe("the key facts", () => {
  it("are the first four details, in Mission Control's order; the Details tab holds only the rest", () => {
    const product = fixtureProduct({ details: facts(5), questions: [] });
    render(<KeyFacts details={product.details} />);
    expect(screen.getAllByRole("term").map((t) => t.textContent)).toEqual(["Leather", "Width", "Buckle", "Fit"]);
    render(<V2Extras product={product} pages={[]} />);
    expect(screen.getAllByText("Care words")).toHaveLength(1);
    expect(screen.getAllByText("Leather words")).toHaveLength(1);
  });

  it("leave a long one, like a care note, to the Details tab", () => {
    const care = { label: "Care", value: "Wipe with a dry cloth, keep away from water and store it rolled, never folded." };
    const product = fixtureProduct({ details: [care, ...facts(2)], questions: [] });
    render(<KeyFacts details={product.details} />);
    expect(screen.getAllByRole("term").map((t) => t.textContent)).toEqual(["Leather", "Width"]);
    render(<V2Extras product={product} pages={[]} />);
    expect(screen.getAllByText(care.value)).toHaveLength(1);
  });

  it("leave nothing behind on a piece with no details", () => {
    const { container } = render(<KeyFacts details={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the new store's tabs under the purchase", () => {
  const page = (slug: string, title: string) => ({ id: slug, slug, title, seo: { title: "", description: "" }, story: null, changed: "" });
  const pages = [page("refunds", "Refund and cancellation"), page("shipping", "Shipping and delivery"), page("about", "About")];

  it("shows Details, Delivery and returns and Questions, every panel kept in the page for search engines", async () => {
    const product = fixtureProduct({ details: facts(5), questions: [{ question: "Does it stretch?", answer: "A little." }] });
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
    render(<V2Extras product={fixtureProduct({ details: facts(5), questions: [] })} pages={[]} />);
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
