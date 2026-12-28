import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { showLook, useGlow } from "@/lib/season-look";

afterEach(() => {
  act(() => showLook(null));
});

describe("useGlow (W4)", () => {
  it("lights only the places that are switched on, and says when the look is quiet", () => {
    const home = renderHook(() => useGlow("home"));
    const rail = renderHook(() => useGlow("rail"));
    const any = renderHook(() => useGlow("any"));
    expect([home.result.current, rail.result.current, any.result.current]).toEqual([null, null, null]);

    act(() => showLook("christmas", "christmas home buttons quiet"));
    expect(home.result.current).toEqual({ look: "christmas", quiet: true });
    expect(rail.result.current).toBeNull();
    expect(any.result.current).toEqual({ look: "christmas", quiet: true });
    expect(document.documentElement).toHaveAttribute("data-glow", "christmas home buttons quiet");
  });

  it("goes dark when the look ends, leaving no mark behind", () => {
    const home = renderHook(() => useGlow("home"));
    act(() => showLook("new_year", "new_year home"));
    expect(home.result.current).toEqual({ look: "new_year", quiet: false });

    act(() => showLook("off"));
    expect(home.result.current).toBeNull();
    expect(document.documentElement).not.toHaveAttribute("data-glow");
  });
});
