import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadHome } from "@/lib/api/pages-load";
import { loadProduct } from "@/lib/api/products-load";
import { loadSite } from "@/lib/api/site";

import { houseShare } from "./house";

vi.mock("@/lib/api/pages-load", () => ({ loadHome: vi.fn() }));
vi.mock("@/lib/api/products-load", () => ({ loadProduct: vi.fn() }));
vi.mock("@/lib/api/site", () => ({ loadSite: vi.fn() }));

const home = (sections: unknown[]) => vi.mocked(loadHome).mockResolvedValue(sections as never);
const mode = (state: string) => vi.mocked(loadSite).mockResolvedValue({ state: "ready", site: { mode: { state } } } as never);
const featured = { type: "featured", id: "f", product_slug: "belt", button_label: "" };
const door = { type: "door", id: "d", image: "https://i/door.webp", alt: "A hat" };
const photo = { sources: [{ src: "https://i/belt.webp", width: 1280 }], width: 1280, height: 1600, alt: "The belt" };

describe("houseShare", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mode("open");
  });
  it("is nothing while the store is closed", async () => {
    home([door]);
    for (const state of ["coming_soon", "maintenance"]) {
      mode(state);
      expect(await houseShare()).toEqual([]);
    }
  });
  it("is the piece the home page shows large", async () => {
    home([door, featured]);
    vi.mocked(loadProduct).mockResolvedValue({ state: "ready", product: { images: [photo] } } as never);
    expect(await houseShare()).toMatchObject([{ url: "https://i/belt.webp", alt: "The belt" }]);
  });
  it("is the home page's first photo when that piece is gone", async () => {
    home([featured, door]);
    vi.mocked(loadProduct).mockResolvedValue({ state: "missing" });
    expect(await houseShare()).toEqual([{ url: "https://i/door.webp", alt: "A hat" }]);
  });
  it("is nothing on a home page with no photo", async () => {
    home([{ ...door, image: "" }]);
    expect(await houseShare()).toEqual([]);
  });
});
