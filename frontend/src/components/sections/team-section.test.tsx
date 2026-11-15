import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Person } from "@/lib/sections/people";

import { TeamSection } from "./team-section";

const person = (over: Partial<Person>): Person => ({ type: "person", id: "p", heading: "Simran Dhindsa", eyebrow: "Partner", body: "", image: "", alt: "", focus: "50% 50%", ...over });

describe("TeamSection", () => {
  it("shows each person in order with their role, name and words, and the portrait with its description", () => {
    render(
      <TeamSection
        people={[
          person({ id: "a", heading: "Harman Dhindsa", image: "https://media.example.test/h.webp", alt: "Harman in the workshop", focus: "40% 20%" }),
          person({ id: "b", heading: "Simran Dhindsa", body: "Looks after **the store**." }),
          person({ id: "c", heading: "Akashdeep Singh", eyebrow: "" }),
        ]}
      />,
    );
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => within(li).getByRole("heading", { level: 3 }).textContent)).toEqual(["Harman Dhindsa", "Simran Dhindsa", "Akashdeep Singh"]);
    const img = within(items[0]).getByRole("img", { name: "Harman in the workshop" });
    expect(img.getAttribute("style")).toContain("object-position: 40% 20%");
    expect(within(items[0]).getByText("Partner")).toBeInTheDocument();
    expect(within(items[1]).getByText("the store").tagName).toBe("STRONG");
    expect(within(items[2]).queryByText("Partner")).toBeNull();
  });

  it("shows the initials, hidden from screen readers, until a person has a portrait", () => {
    render(<TeamSection people={[person({ heading: "Akashdeep Singh" })]} />);
    const tile = screen.getByText("AS");
    expect(tile).toHaveAttribute("aria-hidden");
    expect(screen.queryByRole("img")).toBeNull();
  });
});
