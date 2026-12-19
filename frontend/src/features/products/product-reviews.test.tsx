import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buyersFit, fitCountsSchema, type Review, type ReviewsPage } from "@/lib/api/reviews";

import { ProductReviews, reviewByline, reviewMonth } from "./product-reviews";

// The shopper's own review reads their account in the browser; it has its own tests.
vi.mock("./my-review", () => ({ MyReview: () => null }));

const review = (n: number, over: Partial<Review> = {}): Review => ({
  id: `00000000-0000-0000-0000-0000000000${String(n).padStart(2, "0")}`,
  stars: 5,
  body: `Review number ${n}, the leather is soft.`,
  size: "M",
  written_on: "2026-12-10",
  photos: 0,
  reply: "",
  name: "Aarav S.",
  avatar: false,
  picture: "",
  verified: true,
  ...over,
});
const page = (over: Partial<ReviewsPage> = {}): ReviewsPage => ({ count: 1, average: null, reviews: [review(1)], next_cursor: "", fit: { small: 0, true: 0, large: 0 }, ...over });

afterEach(() => vi.unstubAllGlobals());

describe("reviews on the product page", () => {
  it("says the month and that a verified buyer wrote it", () => {
    expect(reviewMonth("2026-12-10")).toBe("December 2026");
    expect(reviewMonth("bad")).toBe("");
    expect(reviewByline(review(1))).toBe("Verified buyer · Size M · December 2026");
    expect(reviewByline(review(1, { size: "" }))).toBe("Verified buyer · December 2026");
  });

  it("shows only the month for a review by someone who did not buy the piece", () => {
    expect(reviewByline(review(1, { verified: false }))).toBe("December 2026");
  });

  it("shows the writer's name with their photo, or their first letter without one", () => {
    const { container } = render(
      <ProductReviews slug="belt" name="Belt" first={page({ count: 2, reviews: [review(1, { avatar: true }), review(2, { name: "Meera K.", avatar: false })] })} />,
    );
    expect(screen.getByText("Aarav S.")).toBeInTheDocument();
    expect(screen.getByText("Meera K.")).toBeInTheDocument();
    expect(container.querySelector(`img[src="/api/reviews/${review(1).id}/avatar"]`)).not.toBeNull();
    expect(container.querySelector(`img[src="/api/reviews/${review(2).id}/avatar"]`)).toBeNull();
    expect(screen.getByText("M")).toBeInTheDocument();
  });

  it("shows the NORAVÉ picture a writer chose for their account", () => {
    const { container } = render(<ProductReviews slug="belt" name="Belt" first={page({ reviews: [review(1, { picture: "set:hat" })] })} />);
    expect(container.querySelector(`img[src="/avatars/hat.webp"]`)).not.toBeNull();
  });

  it("shows no name line when the writer's name is not known", () => {
    render(<ProductReviews slug="belt" name="Belt" first={page({ reviews: [review(1, { name: "" })] })} />);
    expect(screen.queryByText("Aarav S.")).toBeNull();
    expect(screen.getByText("Verified buyer · Size M · December 2026")).toBeInTheDocument();
  });

  it("invites the first review when the piece has none", () => {
    render(<ProductReviews slug="belt" name="Belt" first={page({ count: 0, reviews: [] })} />);
    expect(screen.getByText("No reviews yet. Be the first to say how it wears.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("gives the average only from three reviews", () => {
    const { rerender } = render(<ProductReviews slug="belt" name="Belt" first={page({ count: 2, reviews: [review(1), review(2)] })} />);
    expect(screen.getByText("2 reviews")).toBeInTheDocument();
    expect(screen.queryByText(/out of 5$/)).toBeNull();
    rerender(<ProductReviews key="3" slug="belt" name="Belt" first={page({ count: 3, average: 4.666, reviews: [review(1), review(2), review(3)] })} />);
    expect(screen.getByText(/4\.7 out of 5/)).toBeInTheDocument();
    expect(screen.getByText(", from 3 reviews")).toBeInTheDocument();
  });

  it("shows each review's stars in words, its reply and its photos larger on a tap", async () => {
    const user = userEvent.setup();
    render(<ProductReviews slug="belt" name="Classic Belt" first={page({ reviews: [review(1, { stars: 4, photos: 2, reply: "Thank you for writing." })] })} />);
    expect(screen.getByRole("img", { name: "4 out of 5 stars" })).toBeInTheDocument();
    expect(screen.getByText("Our reply")).toBeInTheDocument();
    expect(screen.getByText("Thank you for writing.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "See photo 2 of 2 larger" }));
    const big = await screen.findByRole("img", { name: "Photo 2 of 2 of Classic Belt, from a verified buyer" });
    expect(big).toHaveAttribute("src", `/api/reviews/${review(1).id}/photos/2`);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("img", { name: /Photo 2 of 2/ })).toBeNull());
  });

  it("adds the next six on Show more once, even on a double tap, and focuses the first new one", async () => {
    const user = userEvent.setup();
    let answer: (v: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((res) => (answer = res)));
    vi.stubGlobal("fetch", fetchMock);
    const firstSix = Array.from({ length: 6 }, (_, i) => review(i + 1));
    render(<ProductReviews slug="belt" name="Belt" first={page({ count: 8, average: 4.5, reviews: firstSix, next_cursor: "c1" })} />);
    const more = screen.getByRole("button", { name: "Show more" });
    await user.click(more);
    await user.click(more);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/products/belt/reviews?cursor=c1");
    // Review 6 comes again (shown again between the pages) and is kept once.
    answer(new Response(JSON.stringify(page({ count: 8, average: 4.5, reviews: [review(6), review(7), review(8)] }))));
    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(8));
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    expect(screen.getByText("Review number 7, the leather is soft.").closest("li")).toHaveFocus();
  });

  it("says plainly when the next reviews cannot load, and keeps the button", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 503 }))));
    render(<ProductReviews slug="belt" name="Belt" first={page({ count: 7, reviews: [review(1)], next_cursor: "c1" })} />);
    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The next reviews could not load. Please try again.");
    expect(screen.getByRole("button", { name: "Show more" })).toBeEnabled();
  });
});

describe("what buyers say about the fit (U5)", () => {
  it("speaks once 3 buyers answered and one answer holds 60 percent", () => {
    expect(buyersFit({ small: 0, true: 2, large: 0 })).toBe("");
    expect(buyersFit({ small: 0, true: 3, large: 0 })).toBe("Most buyers say it fits true to size, 3 of 3.");
    expect(buyersFit({ small: 3, true: 2, large: 0 })).toBe("Most buyers say it runs small, 3 of 5.");
    expect(buyersFit({ small: 1, true: 1, large: 4 })).toBe("Most buyers say it runs large, 4 of 6.");
  });
  it("stays quiet when buyers disagree", () => {
    expect(buyersFit({ small: 2, true: 2, large: 1 })).toBe("");
    expect(buyersFit({ small: 0, true: 0, large: 0 })).toBe("");
  });
  it("reads an older answer without fit counts as none", () => {
    expect(fitCountsSchema.parse(undefined)).toEqual({ small: 0, true: 0, large: 0 });
  });
});
