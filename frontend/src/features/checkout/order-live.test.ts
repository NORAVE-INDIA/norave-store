import { describe, expect, it, vi } from "vitest";

import { isOrderNote, orderLiveAddress, refreshSoon, retryAfter } from "./order-live";

describe("order page live updates", () => {
  it("opens /live on this site for the order, none on a local run unless named", () => {
    expect(orderLiveAddress({ protocol: "https:", host: "norave.in", hostname: "norave.in" }, "NRV-1001")).toBe("wss://norave.in/live?order=NRV-1001");
    expect(orderLiveAddress({ protocol: "http:", host: "localhost:3100", hostname: "localhost" }, "NRV-1001")).toBeNull();
    // The page the On its way email opens joins with its link's key instead of a sign in.
    expect(orderLiveAddress({ protocol: "https:", host: "norave.in", hostname: "norave.in" }, "NRV-1001", undefined, "k_y-1")).toBe("wss://norave.in/live?order=NRV-1001&k=k_y-1");
    expect(orderLiveAddress({ protocol: "http:", host: "localhost:3100", hostname: "localhost" }, "NRV-1001", "ws://localhost:8787/live")).toBe(
      "ws://localhost:8787/live?order=NRV-1001",
    );
  });

  it("refreshes only on an orders note", () => {
    expect(isOrderNote('{"topic":"orders","ref":""}')).toBe(true);
    expect(isOrderNote('{"topic":"stock"}')).toBe(false);
    expect(isOrderNote("pong")).toBe(false);
    expect(isOrderNote("not json")).toBe(false);
    expect(isOrderNote("null")).toBe(false);
    expect(isOrderNote(new ArrayBuffer(1))).toBe(false);
  });

  it("waits longer after each drop, at most half a minute", () => {
    expect([0, 1, 2, 5, 9].map(retryAfter)).toEqual([1000, 2000, 4000, 30_000, 30_000]);
  });
});

describe("refreshSoon", () => {
  it("refreshes once for changes that arrive together", () => {
    vi.useFakeTimers();
    const refresh = vi.fn();
    refreshSoon(refresh);
    refreshSoon(refresh);
    refreshSoon(refresh);
    vi.advanceTimersByTime(400);
    expect(refresh).toHaveBeenCalledTimes(1);
    refreshSoon(refresh);
    vi.advanceTimersByTime(400);
    expect(refresh).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
