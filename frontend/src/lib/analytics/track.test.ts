import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flush, resetTracker, settle, track } from "./track";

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
  it("counts nothing in the private preview of a draft", () => {
    window.history.replaceState(null, "", "/preview?look=new_year");
    track("lights", { on: false });
    flush();
    expect(sent).toHaveLength(0);
    window.history.replaceState(null, "", "/");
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

describe("settle", () => {
  it("returns at once when nothing is queued or on its way", async () => {
    await expect(settle()).resolves.toBeUndefined();
  });

  it("waits for a batch that already left and has not been answered yet", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))));
    track("page_view");
    flush();
    let done = false;
    const waiting = settle().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(500);
    expect(done).toBe(false);
    answer(new Response(null, { status: 204 }));
    await waiting;
    expect(done).toBe(true);
  });

  it("gives up after two seconds when the store does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    track("page_view");
    flush();
    let done = false;
    const waiting = settle().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(1900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    await waiting;
    expect(done).toBe(true);
  });

  it("clears the waiting timer and the flush timer when it finishes", async () => {
    track("page_view");
    await settle();
    expect(vi.getTimerCount()).toBe(0);
  });
});
