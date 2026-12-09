import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({ result: { state: "unpublished" } as unknown }));
vi.mock("@/lib/api/site", () => ({ loadSite: vi.fn(async () => live.result) }));
vi.mock("@/lib/api/account-load", () => ({ loadSignInOn: vi.fn(async () => false) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./site-frame", () => ({ SiteFrame: () => null, siteStyleCSS: () => null }));

import { SiteShell } from "./site-shell";

const draw = async (v2: boolean) => renderToStaticMarkup(await SiteShell({ children: null, v2 }));

describe("the store's full page messages", () => {
  it("wear the new store's look in the new store: its mark, its colours and its headline face", async () => {
    live.result = { state: "unpublished" };
    const html = await draw(true);
    expect(html).toContain("We are getting everything ready.");
    expect(html).toContain('data-store="v2"');
    expect(html).toContain("<style>");
    expect(html).toContain("v2:font-(family-name:--font-headline)");
  });

  it("keep the reference in the brand's body face in the new store, and today's look in today's store", async () => {
    live.result = { state: "unavailable", requestId: "req-1" };
    expect(await draw(true)).toMatch(/v2:font-sans[^"]*">Reference req-1/);
    const today = await draw(false);
    expect(today).toContain("The store is taking a short pause.");
    expect(today).not.toContain('data-store="v2"');
    expect(today).not.toContain("<style>");
  });

  it("show a closed store in the new store's look, round theme button included, in today's store too", async () => {
    const mode = { state: "maintenance", title: "The house is being refined.", body: "Back soon." };
    live.result = { state: "ready", site: { mode, brand: { name: "NORAVÉ" }, theme: { accent: "red" } } };
    const html = await draw(false);
    expect(html).toContain("Back shortly");
    expect(html).toContain("refined.");
    expect(html).toContain('data-store="v2"');
    expect(html).toContain("rounded-full");
  });
});
