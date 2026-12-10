import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PinnedAction } from "./pinned-action";

afterEach(() => vi.unstubAllGlobals());

describe("the button held at the foot (the bag's checkout)", () => {
  it("holds a copy only while the page's own button is out of view", () => {
    let report: (onScreen: boolean) => void = () => {};
    class Watch {
      constructor(cb: IntersectionObserverCallback) {
        report = (onScreen) => cb([{ isIntersecting: onScreen } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", Watch);
    render(
      <PinnedAction>
        <button type="button">Checkout</button>
      </PinnedAction>,
    );
    expect(screen.getAllByRole("button", { name: "Checkout" })).toHaveLength(1);
    act(() => report(false));
    expect(screen.getAllByRole("button", { name: "Checkout" })).toHaveLength(2);
  });
});
