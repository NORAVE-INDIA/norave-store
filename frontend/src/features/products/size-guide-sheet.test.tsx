import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SizeGuideSheet } from "./size-guide-sheet";

const product = {
  slug: "ranch-hat",
  name: "Ranch Hat",
  fit_note: "Runs half a size small.",
  size_chart: {
    kind: "hats",
    columns: ["Hat size", "Head (cm)", "Head (in)"],
    rows: [
      ["7", "56", "22"],
      ["7 1/4", "58", "22 3/4"],
    ],
    note: "Measure above the ears.",
  },
};

describe("size guide sheet", () => {
  it("opens the chart with its fit note and how to measure, and closes with Esc and the close button", async () => {
    const user = userEvent.setup();
    render(<SizeGuideSheet product={product} guidePage />);
    await user.click(screen.getByRole("button", { name: "Size guide" }));
    const sheet = await screen.findByRole("dialog");
    expect(screen.getByRole("columnheader", { name: "Head (cm)" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "7 1/4" })).toBeInTheDocument();
    expect(sheet).toHaveTextContent("Runs half a size small.");
    expect(sheet).toHaveTextContent("Measure above the ears.");
    expect(screen.getByRole("link", { name: "The full size guide" })).toHaveAttribute("href", "/pages/size-guide");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Size guide" }));
    await user.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("finds the size from a measurement, switches units and picks from the chart", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<SizeGuideSheet product={product} guidePage={false} chosen="7" pickable={["7", "7 1/4"]} onPick={onPick} />);
    await user.click(screen.getByRole("button", { name: "Size guide" }));
    await screen.findByRole("dialog");
    // cm by default: the inch column is hidden until switched.
    expect(screen.queryByRole("columnheader", { name: "Head (in)" })).toBeNull();
    await user.type(screen.getByLabelText("Find your size"), "57");
    expect(await screen.findByText("Between two sizes, so 7 1/4, the larger.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose size 7 1/4, fits you" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose size 7, chosen" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "in" }));
    expect(screen.getByRole("columnheader", { name: "Head (in)" })).toBeInTheDocument();
    expect(screen.getByLabelText("Find your size")).toHaveValue("22.4");
    expect(screen.getByText("Between two sizes, so 7 1/4, the larger.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Choose 7 1/4" }));
    expect(onPick).toHaveBeenCalledWith("7 1/4");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the found size as the shopper's own, and marks it in the chart", async () => {
    const user = userEvent.setup();
    const onKeep = vi.fn();
    const { rerender } = render(<SizeGuideSheet product={product} guidePage={false} onKeep={onKeep} />);
    await user.click(screen.getByRole("button", { name: "Size guide" }));
    await user.type(await screen.findByLabelText("Find your size"), "58");
    await screen.findByText("Size 7 1/4 fits.");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Keep as my size" })).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Keep as my size" }));
    expect(onKeep).toHaveBeenCalledWith("7 1/4");
    rerender(<SizeGuideSheet product={product} guidePage={false} onKeep={onKeep} yourSize="7 1/4" />);
    expect(screen.getAllByText("Your size").length).toBeGreaterThan(0);
    expect(screen.getByText("Yours")).toBeInTheDocument();
  });

  it("shows nothing without a chart", () => {
    const { container } = render(<SizeGuideSheet product={{ ...product, size_chart: null }} guidePage={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});
