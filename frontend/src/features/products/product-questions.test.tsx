import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ProductLegal } from "./product-legal";
import { ProductQuestions } from "./product-questions";

describe("product details and questions", () => {
  it("lists the written details before the legal facts", () => {
    render(<ProductLegal legal={{ country_of_origin: "India" } as never} details={[{ label: "Material", value: "Wool felt" }]} />);
    const terms = screen.getAllByRole("term").map((t) => t.textContent);
    expect(terms[0]).toBe("Material");
    expect(screen.getByText("Wool felt")).toBeInTheDocument();
    expect(terms).toContain("Country of origin");
  });

  it("opens each question to its answer, and shows nothing when there are none", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<ProductQuestions questions={[{ question: "Does it run small?", answer: "Order your usual size." }]} />);
    expect(screen.getByRole("heading", { name: "Questions" })).toBeInTheDocument();
    const details = container.querySelector("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    await user.click(screen.getByText("Does it run small?"));
    expect(details.open).toBe(true);
    expect(screen.getByText("Order your usual size.")).toBeVisible();
    rerender(<ProductQuestions questions={[]} />);
    expect(screen.queryByRole("heading", { name: "Questions" })).toBeNull();
  });
});
