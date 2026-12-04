import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render as plain, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SizesSection } from "./sizes-section";

afterEach(() => vi.unstubAllGlobals());

/** The card shares the sizes with product pages through the query cache, as on the page. */
const render = (ui: React.ReactElement) => plain(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const answer = (status: number, body: unknown) => vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body });

describe("Your sizes", () => {
  it("keeps a size picked from the charts' sizes, and lists only kinds that have some", async () => {
    const user = userEvent.setup();
    const fetchMock = answer(200, { mine: { hats: "7 1/4" }, choices: { hats: ["7", "7 1/4"] } });
    vi.stubGlobal("fetch", fetchMock);
    render(<SizesSection initial={{ mine: {}, choices: { hats: ["7", "7 1/4"], boots: [] } }} />);
    expect(screen.queryByText("Boot size")).toBeNull();
    await user.click(screen.getByLabelText("Hat size"));
    await user.click(await screen.findByRole("option", { name: "7 1/4" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/account/sizes");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ kind: "hats", size: "7 1/4" });
    expect(await screen.findByText("Kept. Pieces in 7 1/4 show it as your size.")).toBeInTheDocument();
  });

  it("says so when the sizes could not be read, or when no piece has a chart yet", () => {
    const { unmount } = render(<SizesSection initial={null} />);
    expect(screen.getByText(/could not be read just now/)).toBeInTheDocument();
    unmount();
    render(<SizesSection initial={{ mine: {}, choices: {} }} />);
    expect(screen.getByText(/once our pieces have size charts/)).toBeInTheDocument();
  });
});
