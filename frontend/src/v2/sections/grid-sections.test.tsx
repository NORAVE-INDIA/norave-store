import { cleanup, fireEvent, render as plain, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RailHead, railDot, TODAY_RAIL } from "@/components/sections/trending-rail/rail-head";
import { BagProvider } from "@/features/bag/bag-provider";
import type { CollectionCard } from "@/lib/api/collections";
import type { Look } from "@/lib/api/looks";
import type { ProductCard } from "@/lib/api/products";
import type { SectionOf } from "@/lib/api/sections";

import type { Person } from "@/lib/sections/people";
import { fixtureImage, fixtureLook } from "@/test/fixtures";

import { CollectionTile } from "../collections/collection-tile";
import { BandSection } from "./band-section";
import { FeaturedSection, gridPhotos } from "./featured-section";
import { LookbookSection } from "./lookbook-section";
import { ProductsSection } from "./products-section";
import { TeamSection } from "./team-section";
import { TilesSection } from "./tiles-section";
import { V2_RAIL } from "./trending-section";

const getLooks = vi.hoisted(() => vi.fn(async (): Promise<Look[]> => []));
// The card's button opens its page through the router when the piece cannot load.
vi.mock("@/lib/api/looks", () => ({ getLooks: () => getLooks() }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: () => {} }) }));

/** Cards carry the heart, which reads saved pieces through the page's query cache, as in the page frame. */
const render = (ui: React.ReactElement) => plain(ui, { wrapper: BagProvider });

const card = (i: number, over: Partial<ProductCard> = {}): ProductCard => ({
  slug: `piece-${i}`,
  name: `Piece ${i}`,
  price_paise: 149900,
  mrp_paise: null,
  image: null,
  hover_image: null,
  stock: "in_stock",
  sell_state: "notify",
  ...over,
});
const cards = (n: number) => Array.from({ length: n }, (_, i) => card(i + 1));
const products = (over: Partial<SectionOf<"products">> = {}): SectionOf<"products"> => ({ id: "s", type: "products", heading: "", layout: "grid", view_all: "", ...over });
const cover = { alt: "", width: 800, height: 1000, sources: [{ width: 800, src: "https://media.example.test/c.webp" }] };
const collection = (slug: string, name: string, count = 3): CollectionCard => ({ slug, name, description: "", cover, count });

describe("the new store's products section", () => {
  it("puts the heading and the way to every piece in one row above the grid", async () => {
    render((await ProductsSection({ section: products({ count: 2, view_all: "Every piece" }), products: cards(4) }))!);
    const heading = screen.getByRole("heading", { level: 2, name: "Shop" });
    const link = screen.getByRole("link", { name: "Every piece" });
    expect(link).toHaveAttribute("href", "/shop");
    expect(heading.parentElement).toBe(link.parentElement);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Piece 1", "Piece 2"]);
  });

  it("leaves the link out when every piece is already shown", async () => {
    render((await ProductsSection({ section: products({ heading: "New in" }), products: cards(3) }))!);
    expect(screen.getByRole("heading", { level: 2, name: "New in" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View all" })).toBeNull();
  });

  it("shows the price with the saving on the card, linked to the piece", async () => {
    render((await ProductsSection({ section: products(), products: [card(1, { price_paise: 71000, mrp_paise: 100000 })] }))!);
    const link = screen.getByRole("link", { name: /^Piece 1/ });
    expect(link).toHaveAttribute("href", "/products/piece-1");
    expect(link).toHaveTextContent("₹710");
    expect(link).toHaveTextContent("29%");
  });

  it("keeps the link when a full page loaded, even if every piece loaded is shown", async () => {
    render((await ProductsSection({ section: products(), products: cards(3), fullPage: true }))!);
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/shop");
  });

  it("draws the numbered list when Mission Control chose it", async () => {
    render((await ProductsSection({ section: products({ layout: "list", heading: "The list" }), products: cards(2) }))!);
    expect(screen.getByRole("heading", { level: 2, name: "The list" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("dims a sold-out piece on both its photos and says so on the photo", async () => {
    const photo = { alt: "", width: 800, height: 1000, sources: [{ width: 800, src: "https://media.example.test/p.webp" }] };
    render((await ProductsSection({ section: products(), products: [card(1, { image: photo, hover_image: photo, sell_state: "ready", stock: "sold_out" })] }))!);
    const link = screen.getByRole("link", { name: /^Piece 1/ });
    expect(link).toHaveTextContent("Sold out");
    const [main, second] = link.querySelectorAll("img");
    expect(main).toHaveClass("opacity-60");
    expect(second.className).toContain("group-hover:opacity-60");
    expect(second.className).not.toContain("group-hover:opacity-100");
  });

  it("puts the way to the Lookbook beside an odd piece out, once he has a tall photo", async () => {
    const tall = fixtureLook({ kind: "scene", image: fixtureImage({ width: 900, height: 1200 }) });
    getLooks.mockResolvedValueOnce([tall]);
    render((await ProductsSection({ section: products(), products: cards(1) }))!);
    expect(screen.getByRole("link", { name: "See them worn" })).toHaveAttribute("href", "/lookbook");
    cleanup();
    getLooks.mockResolvedValueOnce([{ ...tall, image: fixtureImage({ width: 1600, height: 900 }) }]);
    render((await ProductsSection({ section: products(), products: cards(1) }))!);
    expect(screen.queryByRole("link", { name: "See them worn" })).toBeNull();
    cleanup();
    getLooks.mockClear();
    render((await ProductsSection({ section: products(), products: cards(2) }))!);
    expect(getLooks).not.toHaveBeenCalled(); // an even row is full already
  });

  it("shows nothing when there are no live pieces", async () => {
    const { container } = render((await ProductsSection({ section: products(), products: [] })) ?? <></>);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the new store's tiles", () => {
  it("draws each category as a photo card under a heading row, with its count", () => {
    render(<TilesSection section={{ id: "t", type: "tiles", heading: "Shop by category", view_all: "" }} collections={[collection("hats", "Hats"), collection("belts", "Belts", 0)]} />);
    expect(screen.getByRole("heading", { level: 2, name: "Shop by category" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Hats/ })).toHaveAttribute("href", "/collections/hats");
    expect(screen.getByRole("link", { name: /Belts/ })).toHaveTextContent("Coming soon");
    expect(screen.getAllByRole("link", { name: "Shop all" })).toHaveLength(1);
  });

  it("keeps the way to the shop under the tiles when there is no heading row", () => {
    render(<TilesSection section={{ id: "t", type: "tiles", heading: "", view_all: "Every category" }} collections={[collection("hats", "Hats")]} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Hats"]);
    expect(screen.getByRole("link", { name: "Every category" })).toHaveAttribute("href", "/shop");
  });

  it("sets a category without a photo in the page's ink, not the light type meant for a photo", () => {
    // Only the page of every collection shows one; the home's tiles leave it out.
    render(
      <ul>
        <CollectionTile collection={{ ...collection("hats", "Hats"), cover: null }} />
        <CollectionTile collection={collection("belts", "Belts")} />
      </ul>,
    );
    const bare = screen.getByRole("link", { name: /Hats/ });
    expect(bare).toHaveClass("text-foreground");
    expect(bare).not.toHaveClass("on-photo");
    expect(within(bare).queryByRole("img")).toBeNull();
    expect(screen.getByRole("link", { name: /Belts/ })).toHaveClass("on-photo");
  });
});

describe("the new store's band", () => {
  it("shows the names in the house headline face, as today's store does, and nothing with no pieces", () => {
    const { container, rerender } = render(<BandSection products={[card(1)]} />);
    const name = screen.getAllByText("Piece 1")[0].closest("li, p");
    expect(name).toHaveClass("font-luxe");
    expect(name).not.toHaveClass("font-display");
    rerender(<BandSection products={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

const photo = { alt: "", width: 800, height: 1000, sources: [{ width: 800, src: "https://media.example.test/p.webp" }] };

describe("the new store's featured piece", () => {
  it("opens the piece from one link holding its name, price and the button words from Mission Control", () => {
    render(<FeaturedSection id="f" button="See the set" card={card(1, { image: photo, price_paise: 299900, mrp_paise: 399900 })} />);
    const link = screen.getByRole("link", { name: /Piece 1/ });
    expect(link).toHaveAttribute("href", "/products/piece-1");
    expect(screen.getByRole("heading", { level: 2, name: "Piece 1" })).toBeInTheDocument();
    expect(link).toHaveTextContent("₹2,999");
    expect(link).toHaveTextContent("See the set");
  });

  it("names the section by its heading, says the stock word and shows one photo, with no second photo on top", () => {
    render(<FeaturedSection id="f" button="" card={card(1, { image: photo, hover_image: photo, sell_state: "ready", stock: "low" })} />);
    const heading = screen.getByRole("heading", { level: 2, name: "Piece 1" });
    expect(screen.getByRole("region", { name: "Piece 1" })).toHaveAttribute("aria-labelledby", heading.id);
    expect(screen.getByText("Only a few left")).toBeInTheDocument();
    // The photo falls back to the piece's name.
    expect(screen.getByRole("img", { name: "Piece 1" })).toBeInTheDocument();
    expect(screen.getByRole("link").querySelectorAll("img")).toHaveLength(1);
  });

  it("adds a lens over the piece's photos three by three for a computer, hidden from screen readers", () => {
    render(<FeaturedSection id="f" button="" card={card(1, { image: photo })} grid={gridPhotos(Array(10).fill(photo))} />);
    expect(screen.getByRole("link").querySelectorAll("img")).toHaveLength(10);
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });

  it("uses the store's button words when Mission Control leaves them empty", () => {
    render(<FeaturedSection id="f" button="" card={card(1, { image: photo })} />);
    expect(screen.getByRole("link")).toHaveTextContent("View the piece");
  });

  it("shows nothing for a missing piece or one with no photo", () => {
    const { container, rerender } = render(<FeaturedSection id="f" button="" card={undefined} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<FeaturedSection id="f" button="" card={card(1)} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the new store's team", () => {
  it("rounds the portraits and sets the roles in the house's label style", () => {
    const person: Person = { type: "person", id: "a", heading: "Harman Dhindsa", eyebrow: "Partner", body: "", image: "https://media.example.test/h.webp", alt: "Harman", focus: "50% 50%" };
    render(<TeamSection people={[person]} />);
    const frame = screen.getByRole("img", { name: "Harman" }).parentElement;
    expect(frame).toHaveClass("rounded-inner");
    expect(frame).not.toHaveClass("rounded-sm");
    expect(screen.getByText("Partner").closest("p")).toHaveClass("tracking-[0.16em]");
  });
});

describe("the new store's lookbook", () => {
  const looks: Look[] = [fixtureLook({ id: "l1", image: fixtureImage({ alt: "Model in the hat" }), pieces: [{ slug: "west-belt", name: "West Belt", price_paise: 149900, mrp_paise: null, image: fixtureImage(), x: 0.5, y: 0.5 }] })];

  it("dresses the runway with the rounded stage and pieces, spaced labels and round buttons, keeping its behaviour", async () => {
    render(await LookbookSection({ section: { id: "l", type: "lookbook", heading: "The lookbook" }, looks }));
    expect(screen.getByRole("heading", { level: 2, name: "The lookbook" })).toHaveClass("tracking-[0.16em]");
    expect(screen.getByRole("heading", { level: 3, name: "In this look" })).toHaveClass("text-[0.66rem]");
    expect(screen.getByRole("button", { name: "Next look" })).toHaveClass("rounded-full");
    expect(screen.getByRole("group", { name: "The lookbook" }).firstElementChild).toHaveClass("rounded-card");
    const pieces = within(screen.getByRole("list", { name: "Pieces in look 1" }));
    expect(pieces.getByRole("link").firstElementChild).toHaveClass("rounded-inner");
    expect(pieces.getByText("West Belt")).toHaveClass("tracking-[0.16em]");
    expect(screen.getByRole("link", { name: "Shop the look" })).toHaveClass("tracking-[0.16em]");
  });

  it("opens a pin's card with the rounded corners", async () => {
    render(await LookbookSection({ section: { id: "l", type: "lookbook", heading: "" }, looks }));
    const pin = screen.getByRole("link", { name: "West Belt, ₹1,499" });
    fireEvent.pointerEnter(pin, { pointerType: "mouse" });
    expect(within(pin).getByText("West Belt").parentElement).toHaveClass("rounded-inner");
  });

  it("tells his first whole photo and leads to the rest", async () => {
    getLooks.mockResolvedValueOnce([...looks, fixtureLook({ id: "s1", kind: "scene", title: "Last Song" })]);
    render(await LookbookSection({ section: { id: "l", type: "lookbook", heading: "" }, looks }));
    expect(screen.getByRole("article", { name: "Last Song" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all 2 looks" })).toHaveAttribute("href", "/lookbook");
    expect(screen.queryByRole("button", { name: "Next look" })).toBeNull();
  });

  it("shows nothing when there are no looks", async () => {
    const { container } = render(await LookbookSection({ section: { id: "l", type: "lookbook", heading: "" }, looks: [] }));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the rail frame", () => {
  it("sets the small line and heading left in the house headline face", () => {
    plain(<RailHead id="r" eyebrow="This week" heading="Trending now" dress={V2_RAIL} />);
    const heading = screen.getByRole("heading", { level: 2, name: "Trending now" });
    expect(heading).toHaveClass("font-luxe");
    expect(heading.parentElement).not.toHaveClass("text-center");
    expect(screen.getByText("This week")).toHaveClass("tracking-[0.16em]");
  });

  it("marks the piece in the middle in the highlight, and today's in ink", () => {
    expect(railDot(true, V2_RAIL)).toContain("bg-highlight-fill");
    expect(railDot(true, TODAY_RAIL)).toContain("bg-foreground");
    expect(railDot(false, V2_RAIL)).toContain("bg-foreground/25");
  });

  it("leaves out the small line when Mission Control has none", () => {
    const { container } = plain(<RailHead id="r" eyebrow="" heading="Trending now" dress={V2_RAIL} />);
    expect(container.querySelectorAll("p")).toHaveLength(0);
  });
});

describe("gridPhotos", () => {
  it("keeps whole rows of three, at most nine", () => {
    const p = fixtureImage;
    expect(gridPhotos(Array(2).fill(p))).toHaveLength(0);
    expect(gridPhotos(Array(5).fill(p))).toHaveLength(3);
    expect(gridPhotos(Array(6).fill(p))).toHaveLength(6);
    expect(gridPhotos(Array(10).fill(p))).toHaveLength(9);
  });
});
