import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Person } from "@/lib/sections/people";

import { TeamSection } from "./team-section";

const person = (over: Partial<Person>): Person => ({ type: "person", id: "p", heading: "Simran Dhindsa", eyebrow: "Partner", body: "", image: "", alt: "", focus: "50% 50%", ...over });

const PEOPLE = [
  person({ id: "a", heading: "Harman Dhindsa", image: "https://media.example.test/h.webp", alt: "Harman in a dark jacket", focus: "40% 20%" }),
  person({ id: "b", heading: "Simran Dhindsa", body: "Looks after **the store**." }),
  person({ id: "c", heading: "Akashdeep Singh", eyebrow: "" }),
];

describe("TeamSection", () => {
  it("lists each person in order with their role and words, and shows the portrait with its description", () => {
    render(<TeamSection people={PEOPLE} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((li) => within(li).getByRole("heading", { level: 3 }).textContent)).toEqual(["Harman Dhindsa", "Simran Dhindsa", "Akashdeep Singh"]);
    expect(within(rows[0]).getByText("Partner")).toBeInTheDocument();
    expect(within(rows[1]).getByText("the store").tagName).toBe("STRONG");
    expect(within(rows[2]).queryByText("Partner")).toBeNull();
    const img = screen.getByRole("img", { name: "Harman in a dark jacket" });
    expect(img.getAttribute("style")).toContain("object-position: 40% 20%");
  });

  it("rests in black and white, and pointing at a name fades its portrait into colour and quiets the others", () => {
    render(<TeamSection people={PEOPLE} />);
    const img = screen.getByRole("img", { name: "Harman in a dark jacket" });
    expect(img.className).toContain("grayscale");
    expect(img.className).not.toContain("grayscale-0");
    expect(img.className).toContain("transition-[filter,scale]");
    fireEvent.mouseEnter(screen.getAllByRole("listitem")[0]);
    expect(img.className).toContain("grayscale-0");
    expect(img.className).toContain("scale-[1.03]");
    expect(screen.getAllByRole("listitem")[1].className).toContain("opacity-50");
    // A tap on a phone selects (a phone sends a pointer arriving just before the tap, so a tap never toggles off).
    fireEvent.mouseEnter(screen.getAllByRole("listitem")[1]);
    fireEvent.click(screen.getAllByRole("listitem")[1]);
    expect(img.className).not.toContain("grayscale-0");
    expect(screen.getAllByRole("listitem")[0].className).toContain("opacity-50");
    expect(screen.getAllByRole("listitem")[1].className).not.toContain("opacity-50");
  });

  it("shows the initials, hidden from screen readers, until a person has a portrait", () => {
    render(<TeamSection people={[person({ heading: "Akashdeep Singh" })]} />);
    expect(screen.getByText("AS")).toHaveAttribute("aria-hidden");
    expect(screen.queryByRole("img")).toBeNull();
  });
});
