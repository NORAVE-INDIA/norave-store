import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CancelOrder, KeepOrder, ORDER_STATE } from "./cancel-order";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => vi.unstubAllGlobals());

const ok = () => vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));

describe("cancel and keep keep the shopper's place", () => {
  it("lands on the order's status once the request to cancel is sent", async () => {
    vi.stubGlobal("fetch", ok());
    render(
      <>
        {/* A button inside the card, as on the real page, where the sheet would otherwise move the focus. */}
        <div id={ORDER_STATE} tabIndex={-1} data-testid="state">
          <button type="button">Buy again</button>
        </div>
        <CancelOrder number="NRV-1" totalPaise={149900} />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel this order" }));
    await userEvent.click(await screen.findByRole("button", { name: "Ask to cancel" }));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveFocus());
  });

  it("lands on the order's status once the order is kept", async () => {
    vi.stubGlobal("fetch", ok());
    render(
      <div id={ORDER_STATE} tabIndex={-1} data-testid="state">
        <KeepOrder number="NRV-1" />
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Keep my order" }));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveFocus());
  });
});
