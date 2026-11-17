import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { siteSchema } from "@/lib/api/site";

import { SiteHeader } from "./site-header";

import { BagProvider } from "@/features/bag/bag-provider";

/** Renders inside the bag, as the page frame does. */
const renderBag = (ui: React.ReactElement) => render(ui, { wrapper: BagProvider });

const site = (nav: { label: string; href: string }[]) =>
  siteSchema.parse({
    brand: { name: "NORAVE", tagline: "" },
    announcement: null,
    nav,
    footer: { columns: [], social: [], note: "" },
    home: { eyebrow: "", headline: "Western wear", body: "", cta: null },
    seo: { title: "NORAVE", title_template: "%s | NORAVE", description: "" },
    preview: false,
  });

describe("SiteHeader", () => {
  it("shows the menu from Mission Control, a store page in the same tab and an outside address in a new one", () => {
    renderBag(<SiteHeader site={site([{ label: "Leather belts", href: "/products/classic-leather-belt" }, { label: "Amazon", href: "https://www.amazon.in/norave" }])} />);
    const menu = screen.getByRole("navigation", { name: "Main" });
    const belts = within(menu).getByRole("link", { name: "Leather belts" });
    expect(belts).toHaveAttribute("href", "/products/classic-leather-belt");
    expect(belts).not.toHaveAttribute("target");
    const amazon = within(menu).getByRole("link", { name: "Amazon (opens in a new tab)" });
    expect(amazon).toHaveAttribute("target", "_blank");
    expect(amazon).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("with no menu shows no empty list", () => {
    renderBag(<SiteHeader site={site([])} />);
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  });

  it("the phone menu lists the same links, and an outside one says it opens a new tab", async () => {
    const user = userEvent.setup();
    renderBag(<SiteHeader site={site([{ label: "Leather belts", href: "/products/classic-leather-belt" }, { label: "Amazon", href: "https://www.amazon.in/norave" }])} />);
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("link", { name: "Leather belts" })).toHaveAttribute("href", "/products/classic-leather-belt");
    expect(within(dialog).getByRole("link", { name: "Amazon (opens in a new tab)" })).toHaveAttribute("target", "_blank");
  });
});
