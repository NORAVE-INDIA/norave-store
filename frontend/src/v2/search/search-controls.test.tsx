import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SearchControls } from "./search-controls";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));

const controls = (q: string, offers = false) =>
  render(
    <SearchControls q={q} offers={offers} sending={<p>Loading</p>}>
      <p>Results</p>
    </SearchControls>,
  );

beforeEach(() => {
  localStorage.clear();
  router.push.mockClear();
  router.replace.mockClear();
});

describe("SearchControls", () => {
  it("turns Deals on for the same words", () => {
    controls("boot");
    fireEvent.click(screen.getByRole("button", { name: "Deals" }));
    expect(router.replace).toHaveBeenCalledWith("/search?q=boot&offers=1", { scroll: false });
  });

  it("keeps Offers on for new words, cleaned", () => {
    controls("boot", true);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the store" }), { target: { value: "  felt   hat " } });
    fireEvent.submit(screen.getByRole("search"));
    expect(router.push).toHaveBeenCalledWith("/search?q=felt+hat&offers=1");
  });

  it("offers no Offers chip before any words", () => {
    controls("");
    expect(screen.queryByRole("button", { name: "Deals" })).toBeNull();
    expect(screen.getByText("Results")).toBeInTheDocument();
  });

  it("swaps the results for suggestions while new words are typed, and brings them back for the words searched", () => {
    controls("boot");
    expect(screen.getByText("Results")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the store" }), { target: { value: "boots for" } });
    expect(screen.queryByText("Results")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the store" }), { target: { value: " boot " } });
    expect(screen.getByText("Results")).toBeInTheDocument();
  });

  it("searches with the magnifier and keeps the words for the empty search page", () => {
    controls("");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the store" }), { target: { value: "Felt Hat" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(router.push).toHaveBeenCalledWith("/search?q=Felt+Hat");
    expect(JSON.parse(localStorage.getItem("norave.recent-searches") ?? "[]")).toEqual(["Felt Hat"]);
  });
});

// A stand in for the browser's speech to text: the test says what it "hears".
type Ear = { onresult: ((e: unknown) => void) | null; onerror: ((e: unknown) => void) | null; onend: (() => void) | null; lang: string };
const started: Ear[] = [];
const ear = () => started.at(-1);
class FakeRecognition {
  lang = "";
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: Ear["onresult"] = null;
  onerror: Ear["onerror"] = null;
  onend: Ear["onend"] = null;
  start() {
    started.push(this);
  }
  stop() {
    this.onend?.();
  }
  abort() {}
}
const hears = (text: string, isFinal: boolean) =>
  act(() => ear()?.onresult?.({ results: { length: 1, 0: { isFinal, 0: { transcript: text } } } }));

describe("SearchControls, search by voice", () => {
  beforeEach(() => {
    started.length = 0;
    Object.assign(window, { webkitSpeechRecognition: FakeRecognition });
  });
  afterEach(() => {
    delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });

  it("fills the field as the words are heard, and searches with the whole sentence", () => {
    controls("");
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    expect(ear()?.lang).toBe("en-IN");
    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Listening…");
    expect(screen.getByRole("button", { name: "Stop listening" })).toBeInTheDocument();
    hears("brown", false);
    expect(screen.getByRole("searchbox")).toHaveValue("brown");
    hears("brown boots", true);
    // It listens on through a pause; the shopper's tap (or a longer quiet) ends it and searches.
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    expect(router.push).toHaveBeenCalledWith("/search?q=brown+boots");
  });

  it("listens on through a short pause, and searches after a longer quiet", () => {
    vi.useFakeTimers();
    try {
      controls("");
      fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
      hears("brown", false);
      act(() => vi.advanceTimersByTime(1500));
      expect(router.push).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Stop listening" })).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(600));
      expect(router.push).toHaveBeenCalledWith("/search?q=brown");
    } finally {
      vi.useRealTimers();
    }
  });

  it("typing takes over from the mic: what it hears later never replaces the typed words", () => {
    controls("");
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    hears("brown", false);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "belt" } });
    expect(screen.getByRole("button", { name: "Search by voice" })).toBeInTheDocument();
    // The browser may still hand over a last result, and then end.
    hears("brown boots", true);
    act(() => ear()?.onend?.());
    expect(screen.getByRole("searchbox")).toHaveValue("belt");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("says in the field when the microphone is not allowed", () => {
    controls("");
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    act(() => {
      ear()?.onerror?.({ error: "not-allowed" });
      ear()?.onend?.();
    });
    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Allow the mic to search");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("where the browser cannot listen, opens the keyboard and points to its own mic", () => {
    delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    controls("");
    fireEvent.click(screen.getByRole("button", { name: "Search by voice" }));
    expect(screen.getByRole("searchbox")).toHaveFocus();
    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Use the keyboard's mic");
  });
});
