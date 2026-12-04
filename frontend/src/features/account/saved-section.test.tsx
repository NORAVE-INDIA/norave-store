import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BagProvider } from "@/features/bag/bag-provider";
import { fixtureCard } from "@/test/fixtures";

import { SaveError, SaveHeart } from "./save-heart";
import { SavedSection, savedLine } from "./saved-section";

const piece = { ...fixtureCard(), saved_at: "2026-12-04T00:00:00Z" };

/** A browser that is signed in: the readable mark beside the session cookie. */
beforeEach(() => {
  document.cookie = "nv_ah=qasaved; path=/";
});
afterEach(() => {
  document.cookie = "nv_ah=; max-age=0; path=/";
  vi.unstubAllGlobals();
});

function serve(saveStatus = 200) {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/account/saved") return { ok: true, status: 200, json: async () => ({ pieces: [piece] }) };
    return { ok: saveStatus < 300, status: saveStatus, json: async () => (saveStatus < 300 ? { saved: init?.method === "PUT" } : { error: { code: "TOO_MANY_SAVED", message: "You can keep up to 200 saved pieces. Let one go to save another." } }) };
  });
  vi.stubGlobal("fetch", f);
  return f;
}

describe("saved pieces", () => {
  it("say where each piece stands today", () => {
    expect(savedLine({ sell_state: "notify", stock: "in_stock" })).toBe("Next batch opens soon");
    expect(savedLine({ sell_state: "preorder", stock: "in_stock" })).toBe("Pre-order");
    expect(savedLine({ sell_state: "ready", stock: "sold_out" })).toBe("Sold out");
    expect(savedLine({ sell_state: "ready", stock: "in_stock" })).toBe("");
  });

  it("lists the saved pieces with a heart that lets one go", async () => {
    const user = userEvent.setup();
    const f = serve();
    render(<SavedSection />, { wrapper: BagProvider });
    expect(await screen.findByText(piece.name)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Saved. Let ${piece.name} go` }));
    await waitFor(() => expect(f.mock.calls.some(([u, i]) => u === `/api/account/saved/${piece.slug}` && i?.method === "DELETE")).toBe(true));
  });

  it("never follows a crafted ?save= to another address", async () => {
    const f = serve();
    window.history.pushState(null, "", "/products/x?save=../sizes");
    render(<SaveHeart slug="x" name="X" variant="page" />, { wrapper: BagProvider });
    await screen.findByRole("button", { name: "Save X" });
    await new Promise((r) => setTimeout(r, 50));
    expect(f.mock.calls.some(([, i]) => i?.method === "PUT")).toBe(false);
    expect(window.location.search).toBe("");
    window.history.pushState(null, "", "/");
  });

  it("turns the heart back when the save is refused", async () => {
    const user = userEvent.setup();
    serve(409);
    render(<SaveHeart slug="another-piece" name="Another piece" variant="page" />, { wrapper: BagProvider });
    const heart = await screen.findByRole("button", { name: "Save Another piece" });
    await user.click(heart);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Another piece" })).toHaveAttribute("aria-pressed", "false"));
  });

  it("says why a save was refused, under the price, from any heart's save", async () => {
    const user = userEvent.setup();
    serve(409);
    render(
      <>
        <SaveHeart slug="another-piece" name="Another piece" variant="page" />
        <SaveError />
      </>,
      { wrapper: BagProvider },
    );
    await user.click(await screen.findByRole("button", { name: "Save Another piece" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can keep up to 200 saved pieces.");
  });
});
