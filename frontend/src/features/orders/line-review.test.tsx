import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type OrderPage, orderPageSchema } from "@/lib/api/checkout";

import { LineReview } from "./line-review";
import { reviewLetters } from "./review-sheet";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => vi.unstubAllGlobals());

const BELT = "0190a5c4-0000-7000-8000-00000000000c";
const WORDS = "The leather is soft and the buckle closes cleanly.";

function line(change: Record<string, unknown> = {}): OrderPage["lines"][number] {
  return orderPageSchema.parse({
    number: "NRV-1001", status: "delivered", total_paise: 149900, test: false, placed_at: "2026-12-01T10:00:00Z", pieces: 1, refund: "",
    subtotal_paise: 149900, delivery_paise: 0,
    lines: [{ name: "Classic Belt", size: "M", colour: "", quantity: 1, price_paise: 149900, total_paise: 149900, preorder: false, piece_numbers: [], promise: "",
      variant_id: BELT, slug: "classic-belt", can_review: true, ...change }],
  }).lines[0];
}

describe("reviewLetters", () => {
  it("counts as the store does: one space between words, the ends trimmed", () => {
    expect(reviewLetters("  Nice          belt.   \n\n\n   ")).toBe(10);
    expect(reviewLetters("ab\n\n\n\ncd")).toBe(6);
  });
  it("trims each line and drops invisible characters, as the store does", () => {
    expect(reviewLetters("ab   \n   cd")).toBe(5);
    expect(reviewLetters("a\u200bb\u0007c\r\nd")).toBe(5);
  });
});

describe("A review on a piece of the order", () => {
  it("shows nothing for a piece that was not kept and has no review", () => {
    const { container } = render(<LineReview number="NRV-1001" line={line({ can_review: false })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("writes a review once there are stars and enough words, and says it is with the team", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LineReview number="NRV-1001" line={line()} />);
    await userEvent.click(screen.getByRole("button", { name: "Write a review" }));
    const send = await screen.findByRole("button", { name: "Send review" });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "4 stars, very good" }));
    expect(screen.getByText("Very good")).toBeInTheDocument();
    // Two letters are not words yet: Send waits, and no minimum is ever named (owner 11 Dec 2026).
    await userEvent.type(screen.getByLabelText("Your words"), "Ok");
    expect(screen.getByText("2 of 1,000 letters")).toBeInTheDocument();
    expect(screen.queryByText(/at least/i)).toBeNull();
    expect(send).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Your words"));
    await userEvent.type(screen.getByLabelText("Your words"), "Fab");
    expect(send).toBeEnabled();
    await userEvent.clear(screen.getByLabelText("Your words"));
    await userEvent.type(screen.getByLabelText("Your words"), WORDS);
    expect(send).toBeEnabled();
    await userEvent.click(send);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Thank you. Your review is with our team."));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/orders/NRV-1001/reviews");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ variant_id: BELT, stars: 4, body: WORDS, fit: "", photos: [], keep_photos: true });
  });

  it("asks how a piece with sizes fitted, the arrows choose and a second tap takes it back (U5)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LineReview number="NRV-1001" line={line()} />);
    await userEvent.click(screen.getByRole("button", { name: "Write a review" }));
    const fits = await screen.findByRole("radiogroup", { name: "How did it fit?" });
    const small = screen.getByRole("radio", { name: "Small" });
    await userEvent.click(small);
    await userEvent.click(small);
    expect(small).not.toBeChecked();
    small.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "True to size" })).toBeChecked();
    expect(fits).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "5 stars, excellent" }));
    await userEvent.type(screen.getByLabelText("Your words"), WORDS);
    await userEvent.click(screen.getByRole("button", { name: "Send review" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ stars: 5, fit: "true" });
  });

  it("never asks how a piece without sizes fitted", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LineReview number="NRV-1001" line={line({ size: "" })} />);
    await userEvent.click(screen.getByRole("button", { name: "Write a review" }));
    await screen.findByRole("button", { name: "Send review" });
    expect(screen.queryByRole("radiogroup", { name: "How did it fit?" })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "5 stars, excellent" }));
    await userEvent.type(screen.getByLabelText("Your words"), WORDS);
    await userEvent.click(screen.getByRole("button", { name: "Send review" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).not.toHaveProperty("fit");
  });

  it("keeps the words when the account has no name yet, and offers to add it", async () => {
    const refusal = { error: { code: "NAME_NEEDED", message: "Please add your name to your account first." } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(refusal), { status: 403 })));
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/orders/NRV-1001", search: "", assign });
    render(<LineReview number="NRV-1001" line={line()} />);
    await userEvent.click(screen.getByRole("button", { name: "Write a review" }));
    await userEvent.click(await screen.findByRole("radio", { name: "4 stars, very good" }));
    await userEvent.type(screen.getByLabelText("Your words"), WORDS);
    await userEvent.click(screen.getByRole("button", { name: "Send review" }));
    expect(await screen.findByText("Please add your name to your account first.")).toBeInTheDocument();
    expect(screen.getByLabelText("Your words")).toHaveValue(WORDS);
    expect(assign).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Add your name" }));
    expect(assign).toHaveBeenCalledWith("/account/welcome?next=%2Forders%2FNRV-1001");
  });

  it("shows where a review stands, why it is not shown, and our reply once it shows", () => {
    const at = "2026-12-06T10:00:00Z";
    const { rerender } = render(<LineReview number="NRV-1001" line={line({ review: { stars: 3, body: WORDS, state: "waiting", photos: 2, written_at: at } })} />);
    expect(screen.getByRole("img", { name: "3 out of 5 stars" })).toBeInTheDocument();
    expect(screen.getByText("Waiting to be read")).toBeInTheDocument();
    expect(screen.getByText("2 photos")).toBeInTheDocument();
    rerender(<LineReview number="NRV-1001" line={line({ review: { stars: 3, body: WORDS, state: "hidden", reason: "It shares personal details, which we keep off the store.", written_at: at } })} />);
    expect(screen.getByText("Not shown")).toBeInTheDocument();
    expect(screen.getByText(/personal details/)).toBeInTheDocument();
    rerender(<LineReview number="NRV-1001" line={line({ review: { stars: 5, body: WORDS, state: "shown", reply: "Thank you for wearing it.", written_at: at } })} />);
    expect(screen.getByText("Shown on the piece's page")).toBeInTheDocument();
    expect(screen.getByText("Thank you for wearing it.")).toBeInTheDocument();
    rerender(<LineReview number="NRV-1001" line={line({ can_review: false, review: { stars: 2, body: WORDS, state: "returned", reason: "The piece went back to us, so its review is not shown.", written_at: at } })} />);
    expect(screen.queryByRole("button", { name: "Change your review" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("opens a change with the review as it was and can let its photos go", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LineReview number="NRV-1001" line={line({ review: { stars: 5, body: WORDS, state: "shown", photos: 2, written_at: "2026-12-06T10:00:00Z" } })} />);
    await userEvent.click(screen.getByRole("button", { name: "Change your review" }));
    expect(await screen.findByRole("radio", { name: "5 stars, excellent" })).toBeChecked();
    expect(screen.getByLabelText("Your words")).toHaveValue(WORDS);
    await userEvent.click(screen.getByRole("checkbox", { name: "Keep the 2 photos you added before" }));
    await userEvent.click(screen.getByRole("button", { name: "Send the change" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({ stars: 5, keep_photos: false });
  });

  it("removes a review after asking once", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<LineReview number="NRV-1001" line={line({ review: { stars: 1, body: WORDS, state: "waiting", written_at: "2026-12-06T10:00:00Z" } })} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, remove it" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Your review is removed."));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ variant_id: BELT, remove: true });
  });
});
