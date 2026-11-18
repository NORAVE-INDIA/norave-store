import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAfterPageLoad, useAfterPaint, useNearView } from "./use-after-paint";

describe("useAfterPaint", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    // @ts-expect-error test cleanup
    delete window.requestIdleCallback;
  });

  it("is false on the first render so heavy work never blocks the first paint", () => {
    const { result } = renderHook(() => useAfterPaint(1000));
    expect(result.current).toBe(false);
  });

  it("turns true after the delay when the browser has no idle callback", () => {
    const { result } = renderHook(() => useAfterPaint(1000));
    act(() => void vi.advanceTimersByTime(999));
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(2));
    expect(result.current).toBe(true);
  });

  it("waits for an idle moment when the browser offers one, with the delay as its limit", () => {
    const idle = vi.fn((cb: () => void) => {
      setTimeout(cb, 50);
      return 1;
    });
    window.requestIdleCallback = idle as unknown as typeof window.requestIdleCallback;
    const { result } = renderHook(() => useAfterPaint(1000));
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current).toBe(true);
    expect(idle).toHaveBeenCalledTimes(1);
  });

  it("cancels when the view goes away", () => {
    const cancel = vi.fn();
    window.requestIdleCallback = (() => 7) as unknown as typeof window.requestIdleCallback;
    window.cancelIdleCallback = cancel;
    const { unmount } = renderHook(() => useAfterPaint(1000));
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});

describe("useAfterPageLoad (option A: the 3D hat on phones)", () => {
  let handheld = false;
  let state: DocumentReadyState = "loading";
  beforeEach(() => {
    vi.useFakeTimers();
    handheld = false;
    state = "loading";
    window.matchMedia = ((q: string) => ({ matches: handheld, media: q })) as unknown as typeof window.matchMedia;
    vi.spyOn(document, "readyState", "get").mockImplementation(() => state);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("on a computer starts after the first paint, without waiting for the page to load", () => {
    const { result } = renderHook(() => useAfterPageLoad(1000));
    act(() => void vi.advanceTimersByTime(1001));
    expect(result.current).toBe(true);
  });

  it("on a phone waits for the whole page to load first", () => {
    handheld = true;
    const { result } = renderHook(() => useAfterPageLoad(1000));
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current).toBe(false);
    act(() => {
      state = "complete";
      window.dispatchEvent(new Event("load"));
    });
    act(() => void vi.advanceTimersByTime(1001));
    expect(result.current).toBe(true);
  });

  it("on a phone whose page has already loaded starts at the next idle moment", () => {
    handheld = true;
    state = "complete";
    const { result } = renderHook(() => useAfterPageLoad(1000));
    act(() => void vi.advanceTimersByTime(1001));
    expect(result.current).toBe(true);
  });

  it("stops listening when the view goes away", () => {
    handheld = true;
    const off = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderHook(() => useAfterPageLoad(1000));
    unmount();
    expect(off).toHaveBeenCalledWith("load", expect.any(Function));
  });
});

describe("useNearView", () => {
  it("is false until the element comes close, then stays true", () => {
    let fire: (entries: { isIntersecting: boolean }[]) => void = () => {};
    const disconnect = vi.fn();
    window.IntersectionObserver = vi.fn(function (this: unknown, cb: typeof fire) {
      fire = cb;
      return { observe: vi.fn(), disconnect };
    }) as unknown as typeof IntersectionObserver;
    const el = document.createElement("div");
    const { result } = renderHook(() => useNearView({ current: el }));
    expect(result.current).toBe(false);
    act(() => fire([{ isIntersecting: true }]));
    expect(result.current).toBe(true);
    expect(disconnect).toHaveBeenCalled();
  });
});
