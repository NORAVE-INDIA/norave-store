import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SizeGuideSheet } from "./size-guide-sheet";

const product = {
  slug: "ranch-hat",
  name: "Ranch Hat",
  fit_note: "Runs half a size small.",
  size_chart: { kind: "hats", columns: ["Hat size", "Head (cm)"], rows: [["7", "56"], ["7 1/4", "58"]], note: "Measure above the ears." },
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

  it("shows nothing without a chart", () => {
    const { container } = render(<SizeGuideSheet product={{ ...product, size_chart: null }} guidePage={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});
