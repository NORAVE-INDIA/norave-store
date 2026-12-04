import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatMinus } from "@/lib/format/price";

import { LinePrice, SavingFigure, SavingRows } from "./line-price";

// Phase 7c: the redeem moment. Motion itself is checked in the browser; here, what a shopper reads at each end.
describe("a line's price with a redeem code", () => {
  it("shows the plain price alone without a saving", () => {
    render(<LinePrice total={149900} />);
    expect(screen.getByText("₹1,499")).toBeInTheDocument();
    expect(screen.queryByText("now")).toBeNull();
  });

  it("says was and now, and opens on the end state (the new price already in place)", () => {
    const { container } = render(<LinePrice total={149900} saving={14900} />);
    expect(container).toHaveTextContent("Was ₹1,499now ₹1,350");
    // Nothing rolls on a page that opens with the code: the new price starts where it ends.
    const now = screen.getByText("₹1,350", { exact: false }).closest("span");
    expect(now?.getAttribute("style") ?? "").not.toContain("-100%");
  });

  it("takes the new price away when the code goes", async () => {
    const { rerender, container } = render(<LinePrice total={149900} saving={14900} still />);
    rerender(<LinePrice total={149900} saving={0} still />);
    await waitFor(() => expect(container).not.toHaveTextContent("now"));
    expect(container).toHaveTextContent("₹1,499");
  });

  it("writes the saving with a true minus sign, and shows it only while there is one", async () => {
    expect(formatMinus(14900)).toBe("−₹149");
    const { rerender, container } = render(
      <SavingRows shown still>
        <SavingFigure paise={14900} still />
      </SavingRows>,
    );
    expect(container).toHaveTextContent("−₹149");
    rerender(
      <SavingRows shown={false} still>
        <SavingFigure paise={14900} still />
      </SavingRows>,
    );
    await waitFor(() => expect(container).not.toHaveTextContent("₹149"));
  });
});
