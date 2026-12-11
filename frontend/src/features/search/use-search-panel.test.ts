import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSearchPanel } from "./use-search-panel";

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./use-search", () => ({ useSearch: () => ({ result: null }) }));
vi.mock("@/lib/analytics/track", () => ({ track: vi.fn() }));

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
});

describe("See all from a search panel", () => {
  it("adds a page to the history from today's store panel", () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useSearchPanel("boots", onClose));
    act(() => result.current.seeAll());
    expect(onClose).toHaveBeenCalledOnce();
    expect(router.push).toHaveBeenCalledWith("/search?q=boots");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("takes the sheet's own Back step in the new store", () => {
    const { result } = renderHook(() => useSearchPanel("boots", vi.fn(), { replace: true }));
    act(() => result.current.seeAll());
    expect(router.replace).toHaveBeenCalledWith("/search?q=boots");
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("See all after closing parts of a long search", () => {
  it("carries the closed parts to the search page", () => {
    const { result } = renderHook(() => useSearchPanel("black boots size 32", vi.fn(), { replace: true, drop: ["sizes", "colours"] }));
    act(() => result.current.seeAll());
    expect(router.replace).toHaveBeenCalledWith("/search?q=black+boots+size+32&drop=sizes&drop=colours");
  });
});
