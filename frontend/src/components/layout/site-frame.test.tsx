import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { siteSchema } from "@/lib/api/site";
import { fontCSS } from "@/lib/fonts";
import { greyCSS } from "@/lib/greys";

import { SiteFrame } from "./site-frame";

let path = "/";
vi.mock("next/navigation", async (real) => ({ ...(await real<typeof import("next/navigation")>()), usePathname: () => path }));

// next/font only runs inside a Next.js build; each loader hands back its variable class.
vi.mock("next/font/local", () => ({ default: (opts: { variable: string }) => ({ variable: opts.variable, className: "", style: { fontFamily: "" } }) }));
vi.mock("next/font/google", () => {
  const loader = (opts: { variable: string }) => ({
    variable: opts.variable,
    className: "",
    style: { fontFamily: `'${opts.variable.slice(7)}', '${opts.variable.slice(7)} Fallback'` },
  });
  return {
    Cormorant_Garamond: loader,
    DM_Sans: loader,
    EB_Garamond: loader,
    Gelasio: loader,
    Inter: loader,
    Manrope: loader,
    Playfair_Display: loader,
    Source_Sans_3: loader,
  };
});

const site = (extra: Record<string, unknown>) =>
  siteSchema.parse({
    brand: { name: "NORAVE", tagline: "" },
    announcement: null,
    nav: [],
    footer: { columns: [], social: [], note: "" },
    home: { eyebrow: "", headline: "Western wear", body: "", cta: null },
    seo: { title: "NORAVE", title_template: "%s | NORAVE", description: "" },
    preview: false,
    ...extra,
  });

describe("SiteFrame", () => {
  it("renders one style with the picked fonts and greys, and the page inside main", () => {
    const s = site({ fonts: { heading: "playfair", body: "inter" }, theme: { greys: "warm" } });
    const { container } = render(
      <SiteFrame site={s}>
        <p>Page body</p>
      </SiteFrame>,
    );
    const styles = container.querySelectorAll("style");
    expect(styles).toHaveLength(1);
    const css = styles[0].textContent ?? "";
    expect(greyCSS("warm")).toBeTruthy();
    expect(css).toContain(greyCSS("warm") as string);
    const fonts = fontCSS(s.fonts);
    if (fonts) expect(css).toContain(fonts);
    expect(screen.getByRole("main")).toContainElement(screen.getByText("Page body"));
  });

  it("adds no style when the house fonts and neutral greys are used", () => {
    const { container } = render(
      <SiteFrame site={site({})}>
        <p>Page body</p>
      </SiteFrame>,
    );
    expect(container.querySelectorAll("style")).toHaveLength(0);
  });

  it("checkout keeps only the closing note in its footer: no link columns or social links leading away", () => {
    const s = site({
      footer: {
        columns: [{ title: "Shop", links: [{ label: "Leather belts", href: "/products/classic-leather-belt" }] }],
        social: [{ network: "instagram", label: "Instagram", href: "https://www.instagram.com/norave.india" }],
        note: "Write to us any time.",
      },
    });
    path = "/checkout";
    const { unmount } = render(<SiteFrame site={s}>{null}</SiteFrame>);
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Write to us any time.");
    expect(screen.queryByRole("navigation", { name: "Shop" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Instagram/ })).toBeNull();
    unmount();
    path = "/shop";
    render(<SiteFrame site={s}>{null}</SiteFrame>);
    expect(screen.getByRole("navigation", { name: "Shop" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Instagram/ })).toBeInTheDocument();
  });

  it("marks the season on the new store only, and nothing when it is off", () => {
    const mark = (extra: Record<string, unknown>, v2: boolean) => {
      const { container, unmount } = render(<SiteFrame site={site(extra)} v2={v2}><p>Page</p></SiteFrame>);
      const look = container.querySelector("[data-season]")?.getAttribute("data-season");
      unmount();
      return look;
    };
    expect(mark({ season: { look: "christmas" } }, true)).toBe("christmas");
    expect(mark({ season: { look: "christmas" } }, false)).toBeUndefined();
    expect(mark({}, true)).toBeUndefined();
  });
});
