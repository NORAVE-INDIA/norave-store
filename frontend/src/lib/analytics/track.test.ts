import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flush, resetTracker, track } from "./track";

type Batch = { landing: string; referrer: string; events: { name: string; path: string; props: Record<string, unknown> }[] };
const sent: Batch[] = [];

beforeEach(() => {
  resetTracker();
  sent.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)) as Batch);
      return new Response(null, { status: 204 });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("track", () => {
  it("sends one batch a few seconds after the first event, with where the tab landed", async () => {
    window.history.replaceState(null, "", "/products/ranch-belt?utm_source=instagram");
    track("page_view");
    track("size_pick", { slug: "ranch-belt", size: "M" });
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(4000);
    expect(sent).toHaveLength(1);
    expect(sent[0].landing).toBe("/products/ranch-belt?utm_source=instagram");
    expect(sent[0].events.map((e) => e.name)).toEqual(["page_view", "size_pick"]);
    expect(sent[0].events[0].path).toBe("/products/ranch-belt");
    expect(sent[0].events[1].props).toEqual({ slug: "ranch-belt", size: "M" });
  });
  it("names a page already left when asked", () => {
    track("page_leave", { ms: 1200, depth: 50 }, "/collections/hats");
    flush();
    expect(sent[0].events[0].path).toBe("/collections/hats");
  });
  it("sends by beacon on leaving when the browser has one", () => {
    const beacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { sendBeacon: beacon });
    track("page_view");
    flush(true);
    expect(beacon).toHaveBeenCalledOnce();
    expect(sent).toHaveLength(0);
  });
});
