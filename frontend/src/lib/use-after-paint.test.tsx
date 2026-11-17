import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAfterPaint } from "./use-after-paint";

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
