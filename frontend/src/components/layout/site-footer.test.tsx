import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { siteSchema } from "@/lib/api/site";

import { SiteFooter } from "./site-footer";

const site = (footer: Record<string, unknown>) =>
  siteSchema.parse({
    brand: { name: "NORAVE", tagline: "" },
    announcement: null,
    nav: [],
    footer: { columns: [], social: [], note: "", ...footer },
    home: { eyebrow: "", headline: "Western wear", body: "", cta: null },
    seo: { title: "NORAVE", title_template: "%s | NORAVE", description: "" },
    preview: false,
  });

describe("SiteFooter", () => {
  it("shows what Mission Control published: social links that open safely in a new tab, the columns and the note", () => {
    render(
      <SiteFooter
        site={site({
          note: "Made with care.",
          social: [{ network: "instagram", label: "Instagram", href: "https://www.instagram.com/norave.india" }],
          columns: [{ title: "Shop", links: [{ label: "Leather belts", href: "/products/classic-leather-belt" }] }],
        })}
      />,
    );
    const insta = screen.getByRole("link", { name: "Instagram (opens in a new tab)" });
    expect(insta).toHaveAttribute("href", "https://www.instagram.com/norave.india");
    expect(insta).toHaveAttribute("target", "_blank");
    expect(insta).toHaveAttribute("rel", expect.stringContaining("noopener"));
    const shop = screen.getByRole("navigation", { name: "Shop" });
    expect(within(shop).getByRole("link", { name: "Leather belts" })).toHaveAttribute("href", "/products/classic-leather-belt");
    expect(screen.getByText("Made with care.")).toBeInTheDocument();
  });

  it("with nothing published shows only the wordmark, no empty lists", () => {
    render(<SiteFooter site={site({})} />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("names each footer column through its navigation, not a heading, so the page outline stays about the page", () => {
    render(<SiteFooter site={site({ columns: [{ title: "Shop", links: [{ label: "Belts", href: "/products/a" }] }] })} />);
    expect(screen.getByRole("navigation", { name: "Shop" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Shop" })).toBeNull();
    expect(screen.getByText("Shop")).toBeInTheDocument();
  });
});
