import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatInstant } from "@/lib/format/date";

import { ParcelProgress } from "./parcel-progress";

const parcel = {
  step: "on_the_road",
  expected_by: "2026-12-05T12:30:00Z",
  events: [
    { id: 2, at: "2026-12-03T08:53:00Z", step: "on_the_road", city: "Delhi" },
    { id: 1, at: "2026-12-02T10:02:00Z", step: "left_us", city: "Jaipur" },
  ],
};

describe("ParcelProgress", () => {
  it("marks the steps reached, says the expected day and lists each step with its town and time", () => {
    render(<ParcelProgress parcel={parcel} delivered={false} />);
    const steps = screen.getAllByRole("listitem").slice(0, 4);
    expect(steps[1]).toHaveAttribute("aria-current", "step");
    expect(steps[0]).toHaveTextContent("Left us, done");
    expect(steps[2]).not.toHaveTextContent("done");
    expect(screen.getByText("Expected by 5 Dec 2026")).toBeInTheDocument();
    const journey = screen.getByRole("list", { name: "Your parcel's journey" });
    expect(within(journey).getByText("On the road, Delhi")).toBeInTheDocument();
    expect(within(journey).getByText("3 Dec 2026, 2:23 PM")).toBeInTheDocument();
  });

  it("a delivered order shows every step done and no expected day", () => {
    render(<ParcelProgress parcel={parcel} delivered />);
    expect(screen.getAllByRole("listitem")[3]).toHaveAttribute("aria-current", "step");
    expect(screen.queryByText(/Expected by/)).not.toBeInTheDocument();
  });

  it("a parcel the courier delivered shows no expected day while the order waits to be marked delivered", () => {
    render(<ParcelProgress parcel={{ ...parcel, step: "delivered" }} delivered={false} />);
    expect(screen.getAllByRole("listitem")[3]).toHaveAttribute("aria-current", "step");
    expect(screen.queryByText(/Expected by/)).not.toBeInTheDocument();
  });

  it("a delay says we are looking into it, without an expected day", () => {
    render(<ParcelProgress parcel={{ ...parcel, step: "attention" }} delivered={false} />);
    expect(screen.getByText(/met a delay/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")[1]).toHaveAttribute("aria-current", "step"); // still shows On the road reached
    expect(screen.queryByText(/Expected by/)).not.toBeInTheDocument();
  });
});

describe("formatInstant", () => {
  it("is the day and the 12 hour time in IST with uppercase AM/PM", () => {
    expect(formatInstant("2026-12-03T08:53:00Z")).toBe("3 Dec 2026, 2:23 PM");
    expect(formatInstant("2026-12-02T20:05:00Z")).toBe("3 Dec 2026, 1:35 AM");
    expect(formatInstant("nope")).toBe("");
  });
});
