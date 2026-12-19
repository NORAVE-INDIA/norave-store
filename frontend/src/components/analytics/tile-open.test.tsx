import { fireEvent, render, screen } from "@testing-library/react";
import Link from "next/link";
import { describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics/track", () => ({ track: (...a: unknown[]) => track(...a), flush: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

import { Analytics } from "./analytics";

describe("category tiles", () => {
  it("counts a category opened from the home tiles, and not one opened anywhere else", () => {
    render(
      <>
        <Analytics />
        <section data-track-from="tiles">
          <Link href="/collections/hats">Hats</Link>
        </section>
        <Link href="/collections/belts">Belts</Link>
      </>,
    );
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("click", stop);
    track.mockClear();
    fireEvent.click(screen.getByText("Hats"));
    fireEvent.click(screen.getByText("Belts"));
    document.removeEventListener("click", stop);
    expect(track.mock.calls.filter((c) => c[0] === "tile_open")).toEqual([["tile_open", { slug: "hats" }]]);
  });
});

describe("Recently viewed", () => {
  it("counts a piece opened from Recently viewed (U3), and not the same piece opened elsewhere", () => {
    render(
      <>
        <Analytics />
        <ul data-track-from="recent">
          <li>
            <Link href="/products/black-belt">Black belt</Link>
          </li>
        </ul>
        <Link href="/products/black-belt">Same belt</Link>
      </>,
    );
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("click", stop);
    track.mockClear();
    fireEvent.click(screen.getByText("Black belt"));
    fireEvent.click(screen.getByText("Same belt"));
    document.removeEventListener("click", stop);
    expect(track.mock.calls.filter((c) => c[0] === "recent_open")).toEqual([["recent_open", { slug: "black-belt" }]]);
  });
});

describe("Wear it with", () => {
  it("counts a piece opened from Wear it with (U4)", () => {
    render(
      <>
        <Analytics />
        <ul data-track-from="pairs">
          <li>
            <Link href="/products/desert-hat">Desert hat</Link>
          </li>
        </ul>
      </>,
    );
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener("click", stop);
    track.mockClear();
    fireEvent.click(screen.getByText("Desert hat"));
    document.removeEventListener("click", stop);
    expect(track.mock.calls.filter((c) => c[0] === "pair_open")).toEqual([["pair_open", { slug: "desert-hat" }]]);
  });
});
