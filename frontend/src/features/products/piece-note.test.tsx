import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NoteWordsProvider, PieceNote } from "./piece-note";
import { PreorderPromise } from "./preorder-promise";
import { offerLine, pieceNote, stockLabel } from "./stock-label";

const END = "2026-12-24T12:30:00Z"; // 24 Dec, 6:00 PM IST

describe("the piece note words", () => {
  it("fills the count and the date into Mission Control's words", () => {
    const words = { stock_low: "A rare few remain", stock_left: "{count} remain", offer_ends: "Yours at this price until {date}" };
    expect(stockLabel("low", 2, words)).toBe("2 remain");
    expect(stockLabel("low", null, words)).toBe("A rare few remain");
    expect(offerLine(END, words)).toBe("Yours at this price until 24 Dec, 6:00 PM");
  });
  it("keeps the store's own line when the published one lost its blank", () => {
    const words = { stock_low: "Few left", stock_left: "Only a handful", offer_ends: "Ends soon" };
    expect(stockLabel("low", 3, words)).toBe("Only 3 left");
    expect(offerLine(END, words)).toBe("Offer ends 24 Dec, 6:00 PM");
  });
  it("shows Sold out over an offer, an offer over the stock line, and no offer on a Notify me piece", () => {
    expect(pieceNote("sold_out", null, END, "ready", true)).toBe("Sold out");
    expect(pieceNote("low", 2, END, "ready", true)).toBe("Offer ends 24 Dec, 6:00 PM");
    expect(pieceNote("low", 2, END, "ready", false)).toBe("Only 2 left");
    expect(pieceNote("in_stock", null, END, "notify", true)).toBeNull();
    expect(pieceNote("in_stock", null, END, "preorder", true)).toBe("Offer ends 24 Dec, 6:00 PM");
  });
});

describe("PieceNote", () => {
  afterEach(() => vi.useRealTimers());

  it("speaks in the words Mission Control published", () => {
    render(
      <NoteWordsProvider words={{ stock_low: "A rare few remain", stock_left: "{count} remain", offer_ends: "Until {date}", preorder_promise: "" }}>
        <PieceNote stock="low" sellState="ready" />
      </NoteWordsProvider>,
    );
    expect(screen.getByText("A rare few remain")).toBeInTheDocument();
  });

  it("fades the offer out at its end and gives way to the stock line, without a reload", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:29:00Z"));
    render(<PieceNote stock="low" left={2} offerEndsAt={END} sellState="ready" />);
    const offer = screen.getByText("Offer ends 24 Dec, 6:00 PM");
    expect(offer).not.toHaveClass("opacity-0");
    act(() => vi.advanceTimersByTime(60_000));
    expect(offer).toHaveClass("opacity-0");
    act(() => vi.advanceTimersByTime(300));
    expect(screen.queryByText(/Offer ends/)).toBeNull();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
  });

  it("turns an offer off at once on a page served after its end", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T13:00:00Z"));
    render(<PieceNote stock="in_stock" offerEndsAt={END} sellState="ready" />);
    act(() => vi.advanceTimersByTime(300));
    expect(screen.queryByText(/Offer ends/)).toBeNull();
  });

  it("never fades Sold out when an offer behind it ends", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:29:59Z"));
    render(<PieceNote stock="sold_out" offerEndsAt={END} sellState="ready" />);
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByText("Sold out")).not.toHaveClass("opacity-0");
  });
});

describe("PreorderPromise (U6)", () => {
  const words = { stock_low: "", stock_left: "", offer_ends: "" };
  it("gives the line Mission Control published, and nothing when it was cleared", () => {
    const { unmount } = render(
      <NoteWordsProvider words={{ ...words, preorder_promise: "Paid today, or every rupee back." }}>
        <PreorderPromise />
      </NoteWordsProvider>,
    );
    expect(screen.getByText("Paid today, or every rupee back.")).toBeInTheDocument();
    unmount();
    const { container } = render(
      <NoteWordsProvider words={{ ...words, preorder_promise: "  " }}>
        <PreorderPromise />
      </NoteWordsProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
