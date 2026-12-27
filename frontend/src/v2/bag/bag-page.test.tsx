import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BagButton, BagDrawer } from "@/features/bag/bag-drawer";
import { BagProvider } from "@/features/bag/bag-provider";
import { CodeBox } from "@/features/bag/code-box";
import { type BagLine, EMPTY_BAG, totals } from "@/lib/api/bag";
import { FRAME_WORDS } from "@/lib/frame-words";

import { V2BagPage } from "./bag-page";

vi.mock("next/navigation", () => ({ usePathname: () => "/bag", useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const line = (over: Partial<BagLine> = {}): BagLine => ({
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  slug: "classic-leather-belt",
  name: "Classic Leather Belt",
  size: "34",
  other_sizes: true,
  colour: "",
  quantity: 2,
  max: 10,
  price_paise: 149900,
  mrp_paise: 199900,
  batch: null,
  price_added_paise: 149900,
  image: null,
  note: "",
  discount_paise: 0,
  ...over,
});

const answer = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

function Page({ signInOn = false }: { signInOn?: boolean }) {
  return (
    <BagProvider>
      <V2BagPage frame={FRAME_WORDS} signInOn={signInOn} />
    </BagProvider>
  );
}

beforeEach(() => {
  document.cookie = "nv_bh=; max-age=0";
  document.cookie = "nv_ah=; max-age=0";
});
afterEach(() => vi.unstubAllGlobals());

describe("the v2 bag page", () => {
  it("takes over the server's page without a mismatch when the bag is already known in the browser", async () => {
    // The server never reads the bag; in the browser the header's bag button may have read it before this page hydrates.
    const page = (client: QueryClient) => (
      <BagProvider>
        <QueryClientProvider client={client}>
          <V2BagPage frame={FRAME_WORDS} signInOn={false} />
        </QueryClientProvider>
      </BagProvider>
    );
    const box = document.createElement("div");
    box.innerHTML = renderToString(page(new QueryClient()));
    document.body.append(box);
    const known = new QueryClient();
    known.setQueryData(["bag"], EMPTY_BAG);
    const mismatch = vi.fn();
    await act(async () => {
      hydrateRoot(box, page(known), { onRecoverableError: mismatch });
    });
    expect(mismatch).not.toHaveBeenCalled();
    expect(within(box).getByText("Your bag is empty.")).toBeInTheDocument();
    box.remove();
  });

  it("takes over checkout's code box without a mismatch when the bag, and its offers, are already known", async () => {
    const offered = { ...totals([line()]), offers: [{ code: "WELCOME10", for: "new_shoppers" as const, saving_paise: 12900 }] };
    const known = new QueryClient();
    const page = (client: QueryClient) => (
      <BagProvider>
        <QueryClientProvider client={client}>
          <CodeBox code="" tried="" problem="" />
        </QueryClientProvider>
      </BagProvider>
    );
    const box = document.createElement("div");
    box.innerHTML = renderToString(page(new QueryClient()));
    document.body.append(box);
    known.setQueryData(["bag"], offered);
    const mismatch = vi.fn();
    await act(async () => {
      hydrateRoot(box, page(known), { onRecoverableError: mismatch });
    });
    expect(mismatch).not.toHaveBeenCalled();
    expect(within(box).getByText("WELCOME10")).toBeInTheDocument();
    box.remove();
  });

  it("shows each piece with its size and the struck MRP, the count, the sums, Checkout and the promises", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(totals([line()]))));
    render(<Page />);
    const row = (await screen.findByRole("link", { name: "Classic Leather Belt" })).closest("li")!;
    expect(within(row).getByText("Size 34")).toBeInTheDocument();
    expect(within(row).getByText("₹2,998")).toBeInTheDocument();
    // MRP for both pieces, struck through beside the price.
    expect(within(row).getByText("₹3,998").tagName).toBe("S");
    expect(screen.getByText("2 pieces")).toBeInTheDocument();
    const summary = screen.getByRole("complementary", { name: "Order summary" });
    // One Checkout while it is in view: the copy held above the dock comes only once it scrolls away.
    expect(within(summary).getByRole("link", { name: "Checkout" })).toHaveAttribute("href", "/checkout");
    expect(within(summary).getByText(FRAME_WORDS.promise_2)).toBeInTheDocument();
  });

  it("promises no size exchange when nothing in the bag comes in another size", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(totals([line({ other_sizes: false })]))));
    render(<Page />);
    expect(await screen.findByText(FRAME_WORDS.promise_3)).toBeInTheDocument();
    expect(screen.queryByText(FRAME_WORDS.promise_2)).toBeNull();
  });

  it("hides the MRP once a code takes money off the line, so two savings never stack on screen", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(totals([line({ discount_paise: 20000 })]))));
    render(<Page />);
    const row = (await screen.findByRole("link", { name: "Classic Leather Belt" })).closest("li")!;
    expect(within(row).queryByText("₹3,998")).toBeNull();
  });

  it("hides the MRP beside a price that changed since it was added, so the line tells one price story", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(totals([line({ note: "price_changed", price_added_paise: 129900 })]))));
    render(<Page />);
    const row = (await screen.findByRole("link", { name: "Classic Leather Belt" })).closest("li")!;
    expect(within(row).getByText("The price changed from ₹1,299 since you added it.")).toBeInTheDocument();
    expect(within(row).queryByText("₹3,998")).toBeNull();
  });

  it("leaves View bag out of the sheet opened on the bag page itself", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => answer(totals([line()]))));
    render(
      <BagProvider>
        <BagButton />
        <BagDrawer v2 />
      </BagProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Bag, 2 pieces" }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("link", { name: "Checkout" })).toBeInTheDocument();
    // The cursor starts on Close, never ringing the first photo.
    await waitFor(() => expect(within(sheet).getByRole("button", { name: "Close" })).toHaveFocus());
    expect(within(sheet).queryByRole("link", { name: "View bag" })).toBeNull();
  });

  it("says an empty bag plainly with the way to the shop, and the saved pieces only when signed in", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const first = render(<Page signInOn />);
    expect(await screen.findByText("Your bag is empty.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Shop every piece" })).toHaveAttribute("href", "/shop");
    expect(screen.queryByRole("link", { name: "Your saved pieces" })).toBeNull();
    // A shopper whose bag was kept on another device is not left at an empty one.
    expect(screen.getByRole("link", { name: "Sign in to see your kept bag" })).toHaveAttribute("href", "/sign-in?next=%2Fbag");
    first.unmount();
    document.cookie = "nv_ah=abc123";
    render(<Page />);
    expect(await screen.findByRole("link", { name: "Your saved pieces" })).toHaveAttribute("href", "/account#saved");
  });

  it("keeps a keyboard shopper on the page when the last piece is removed", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(answer(totals([line()]))).mockResolvedValueOnce(answer(totals([]))));
    render(<Page />);
    const remove = await screen.findByRole("button", { name: /remove/i });
    remove.focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText("Your bag is empty.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Your bag" })).toHaveFocus());
  });

  it("never calls a bag it could not read empty, and Try again reads it once more", async () => {
    document.cookie = "nv_bh=1";
    const down = () => new Response(JSON.stringify({ error: { message: "The store is busy." } }), { status: 503 });
    // Read twice before giving up (one quiet retry), then well again.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(down()).mockResolvedValueOnce(down()).mockImplementation(async () => answer(totals([line()]))));
    render(<Page />);
    expect(await screen.findByText(/could not be opened just now/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText("Your bag is empty.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Classic Leather Belt" })).toBeInTheDocument();
  });

  it("says so without a connection, and fills in by itself when it is back", async () => {
    document.cookie = "nv_bh=1";
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => answer(totals([line()]))));
    onlineManager.setOnline(false);
    try {
      render(<Page />);
      expect(await screen.findByText(/could not be opened just now/)).toBeInTheDocument();
      act(() => onlineManager.setOnline(true));
      expect(await screen.findByRole("link", { name: "Classic Leather Belt" })).toBeInTheDocument();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
