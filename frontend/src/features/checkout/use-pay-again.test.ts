import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { minutesAndSeconds, usePayAgain } from "./use-pay-again";

describe("usePayAgain", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("counts down, keeps counting after a refresh, and lets Pay back at zero", () => {
    const first = renderHook(() => usePayAgain());
    act(() => first.result.current.waitFor(3));
    act(() => vi.advanceTimersByTime(1000));
    expect(first.result.current.left).toBe(2);
    first.unmount();

    // A refresh: a new page reads the saved end and carries on from it.
    const again = renderHook(() => usePayAgain());
    act(() => vi.advanceTimersByTime(0));
    expect(again.result.current.left).toBe(2);
    act(() => vi.advanceTimersByTime(2000));
    expect(again.result.current.left).toBe(0);
    expect(sessionStorage.getItem("norave:pay-again-at")).toBeNull();
  });

  it("writes the time left as minutes and seconds", () => {
    expect(minutesAndSeconds(161)).toBe("2:41");
    expect(minutesAndSeconds(59)).toBe("0:59");
    expect(minutesAndSeconds(300)).toBe("5:00");
  });
});
