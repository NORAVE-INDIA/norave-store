import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DocumentSection } from "./document-section";

const body = "We keep little.\n\n## What we keep\n\nA number.\n\n### Phone numbers\n\nOnly to tell you.\n\n## Your rights\n\nAsk us.";
const section = { id: "d", type: "document" as const, heading: "Privacy", updated: "2026-11-16", body };

type Watch = (entries: { isIntersecting: boolean; target: Element }[]) => void;
let watch: Watch = () => {};
const disconnect = vi.fn();

beforeEach(() => {
  disconnect.mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: Watch) {
        watch = cb;
      }
      observe() {}
      disconnect() {
        disconnect();
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("DocumentSection", () => {
  it("shows the title as the page heading, the day it last changed and the words with their parts", () => {
    render(<DocumentSection section={section} level="h1" />);
    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByText("16 Nov 2026").closest("time")).toHaveAttribute("dateTime", "2026-11-16");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.id)).toEqual(["what-we-keep", "your-rights"]);
    expect(screen.getByRole("heading", { level: 3 }).id).toBe("phone-numbers");
  });

  it("lists the parts and marks the one being read", () => {
    const { unmount } = render(<DocumentSection section={section} />);
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(nav).getAllByRole("link");
    // Each part shows its number, hidden from screen readers so the link is read by its words alone.
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["01What we keep", "#what-we-keep"],
      ["02Your rights", "#your-rights"],
    ]);
    expect(within(nav).getByRole("link", { name: "What we keep" })).toBeInTheDocument();
    act(() => watch([{ isIntersecting: true, target: document.getElementById("your-rights")! }]));
    expect(within(nav).getByRole("link", { name: "Your rights" })).toHaveAttribute("aria-current", "location");
    expect(within(nav).getByRole("link", { name: "What we keep" })).not.toHaveAttribute("aria-current");
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("shows no contents list for a short page and no date when none was given", () => {
    render(<DocumentSection section={{ ...section, updated: "", body: "Just a few words.\n\n## One part\n\nWords." }} />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });
});
