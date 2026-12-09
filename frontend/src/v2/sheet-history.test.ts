import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useSheetHistory } from "./sheet-history";

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "");
});

describe("a new store sheet and the phone's Back", () => {
  it("opening adds a step that keeps the page's own history state", () => {
    window.history.replaceState({ __NA: true }, "");
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    expect(result.current.open).toBe(true);
    expect(window.history.state).toEqual({ __NA: true, v2Sheet: true });
  });

  it("Back closes the sheet", () => {
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(result.current.open).toBe(false);
  });

  it("Esc or the close button takes the sheet's step away instead of leaving it behind", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => window.dispatchEvent(new PopStateEvent("popstate")));
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    act(() => result.current.onOpenChange(false));
    expect(back).toHaveBeenCalledOnce();
    expect(result.current.open).toBe(false);
  });

  it("a double tap on the cross steps back once, never off the page", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    act(() => result.current.onOpenChange(false));
    act(() => result.current.onOpenChange(false));
    act(() => result.current.onOpenChange(true)); // a tap before the step lands is ignored too
    expect(back).toHaveBeenCalledOnce();
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(result.current.open).toBe(false);
    act(() => result.current.onOpenChange(true)); // and it opens again once the step has landed
    expect(result.current.open).toBe(true);
  });

  it("a link inside closes it without going back, so the link can take the sheet's step", () => {
    const back = vi.spyOn(window.history, "back");
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    act(() => result.current.leave());
    expect(back).not.toHaveBeenCalled();
    expect(result.current.open).toBe(false);
  });

  it("a step back that never lands still closes it, so the sheet is never stuck", () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(window.history, "back").mockImplementation(() => {});
      const { result } = renderHook(() => useSheetHistory());
      act(() => result.current.onOpenChange(true));
      act(() => result.current.onOpenChange(false));
      expect(result.current.open).toBe(true);
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(result.current.open).toBe(false);
      act(() => result.current.onOpenChange(true));
      expect(result.current.open).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses a step left behind again instead of adding another", () => {
    window.history.replaceState({ v2Sheet: true }, "");
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    expect(push).not.toHaveBeenCalled();
    expect(result.current.open).toBe(true);
  });

  it("stops listening once closed, so a later Back is the page's own", () => {
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    act(() => result.current.leave());
    const remove = vi.spyOn(window, "removeEventListener");
    act(() => result.current.onOpenChange(true));
    act(() => result.current.leave());
    expect(remove).toHaveBeenCalledWith("popstate", expect.any(Function));
  });

  it("closes at once when its step is already gone", () => {
    const back = vi.spyOn(window.history, "back");
    const { result } = renderHook(() => useSheetHistory());
    act(() => result.current.onOpenChange(true));
    window.history.replaceState(null, "");
    act(() => result.current.onOpenChange(false));
    expect(back).not.toHaveBeenCalled();
    expect(result.current.open).toBe(false);
  });
});
