import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HeroSection } from "./hero-section";
import { PhotoSection } from "./photo-section";
import { TextSection } from "./text-section";

vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => <div data-testid="hat" /> }));

const HERO = { type: "hero" as const, id: "h", eyebrow: "Estd 2026", headline: "The House of Western Couture", body: "Made with care.", cta: { label: "Shop the house", href: "/shop" }, hat: false };
const TEXT = { type: "text" as const, id: "t", eyebrow: "", heading: "Our story", body: "Made **slowly**.", cta: null, align: "center" as const };
const PHOTO = { type: "photo" as const, id: "p", image: "https://cdn.example/a.webp", alt: "A hat on a bench", focus: "50% 50%", caption: "", eyebrow: "" };

describe("the new store's word sections", () => {
  it("draws a hero's label, its headline at the level given, the body and the pill to its link", () => {
    render(<HeroSection section={HERO} level="h1" />);
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Estd 2026")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The House of Western Couture");
    expect(screen.getByRole("link", { name: "Shop the house" })).toHaveAttribute("href", "/shop");
    expect(screen.queryByTestId("hat")).toBeNull();
  });

  it("sets the page's opening headline large and a later one a step smaller, both keeping their tight leading", () => {
    render(<HeroSection section={HERO} level="h1" />);
    render(<TextSection section={TEXT} />);
    const big = screen.getByRole("heading", { level: 1 });
    const small = screen.getByRole("heading", { level: 2 });
    expect(big).toHaveClass("text-[clamp(2.5rem,5.6vw,5.25rem)]", "leading-[0.98]");
    expect(small).toHaveClass("text-[clamp(1.9rem,3.6vw,3rem)]", "leading-[0.98]");
  });

  it("shows the hat beside a hero only when the page gives it the hat", () => {
    render(<HeroSection section={{ ...HERO, hat: true }} level="h2" hat />);
    expect(screen.getByTestId("hat")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
  });

  it("centres a text section when Mission Control says so, with no button when it has none", () => {
    render(<TextSection section={TEXT} />);
    expect(screen.getByRole("heading", { level: 2, name: "Our story" }).parentElement).toHaveClass("items-center");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("lays no shade or words over a photo that has none", () => {
    const { container } = render(<PhotoSection section={PHOTO} />);
    expect(screen.getByRole("img", { name: "A hat on a bench" })).toBeInTheDocument();
    expect(container.querySelector(".photo-scrim")).toBeNull();
  });

  it("lays the caption over the photo when there is one", () => {
    render(<PhotoSection section={{ ...PHOTO, caption: "Worn in, never worn out." }} />);
    expect(screen.getByText("Worn in, never worn out.")).toBeInTheDocument();
  });
});
