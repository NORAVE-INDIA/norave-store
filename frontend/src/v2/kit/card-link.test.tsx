/* eslint-disable @next/next/no-img-element -- plain photos stand in for a card's, as the tap reads the img elements. */
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// The transition itself is the browser's; here only which photo carries the shared name is checked.
vi.mock("react", async (real) => ({
  ...(await real<object>()),
  ViewTransition: ({ name, children }: { name?: string; children: ReactNode }) => <div data-morph={name ?? ""}>{children}</div>,
}));

import { CardLink, useLanded } from "./card-link";

function Page({ slug }: { slug: string }) {
  const from = useLanded(slug);
  return <p>{from === null ? "plain" : `landed on photo ${from.photo + 1}${from.src ? ` from ${from.src}` : ""}`}</p>;
}

function two() {
  render(
    <>
      <CardLink slug="cognac-belt" className="" photo={<span>first photo</span>}>
        First
      </CardLink>
      <CardLink slug="cognac-belt" className="" photo={<span>second photo</span>}>
        Second
      </CardLink>
    </>,
  );
  const names = () => [...document.querySelectorAll("[data-morph]")].map((n) => n.getAttribute("data-morph"));
  return names;
}

describe("CardLink", () => {
  it("names no photo before a tap, so nothing moves on its own", () => {
    const names = two();
    expect(names()).toEqual(["", ""]);
  });

  it("names only the tapped card's photo, even when the piece is shown twice", () => {
    const names = two();
    const [, second] = screen.getAllByRole("link");
    second.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(second);
    expect(names()).toEqual(["", "photo-cognac-belt"]);
  });

  it("lets go of the name once the product page is there, and that page knows it came from the card", () => {
    const names = two();
    const [, second] = screen.getAllByRole("link");
    second.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(second);
    expect(names()).toEqual(["", "photo-cognac-belt"]);
    render(<Page slug="cognac-belt" />);
    expect(screen.getByText("landed on photo 1")).toBeInTheDocument();
    expect(names()).toEqual(["", ""]);
  });

  it("names nothing when the card opens in a new tab", () => {
    const names = two();
    const [first] = screen.getAllByRole("link");
    first.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(first, { metaKey: true });
    expect(names()).toEqual(["", ""]);
    render(<Page slug="cognac-belt" />);
    expect(screen.getByText("plain")).toBeInTheDocument();
  });

  it("opens on the second photo when the card was showing it (hover or keyboard), so the photo never swaps as it lands", () => {
    render(
      <CardLink
        slug="croc-belt"
        className=""
        photo={
          <>
            <img alt="" src="https://cdn.example/croc-1.webp" />
            <img alt="" data-second src="https://cdn.example/croc-2.webp" style={{ opacity: 1 }} />
          </>
        }
      >
        Croc belt
      </CardLink>,
    );
    const link = screen.getByRole("link");
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    render(<Page slug="croc-belt" />);
    expect(screen.getByText("landed on photo 2")).toBeInTheDocument();
  });

  it("opens on the first photo when the second is hidden, as on a phone", () => {
    render(
      <CardLink slug="croc-belt" className="" photo={<img alt="" data-second src="https://cdn.example/croc-2.webp" style={{ opacity: 0 }} />}>
        Croc belt
      </CardLink>,
    );
    const link = screen.getByRole("link");
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    render(<Page slug="croc-belt" />);
    expect(screen.getByText("landed on photo 1")).toBeInTheDocument();
  });
});
