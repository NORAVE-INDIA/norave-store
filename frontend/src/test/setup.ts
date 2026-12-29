import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => cleanup());

// jsdom has no matchMedia; tests set matches through this flag.
let deviceDark = false;
export function setDeviceDark(v: boolean) {
  deviceDark = v;
}
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("dark") ? deviceDark : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// jsdom cannot draw. Dropdown pixels and the theme rocker skip drawing when there is no context.
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { writable: true, value: () => null });

// jsdom lays nothing out, so there is nothing to scroll.
Element.prototype.scrollTo = () => undefined;

// jsdom fetches no photos, so every one can be painted at once.
HTMLImageElement.prototype.decode = () => Promise.resolve();

// Entrances (motion's useInView) watch the viewport; jsdom has no such observer.
if (typeof globalThis.IntersectionObserver === "undefined") {
  class StillObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  globalThis.IntersectionObserver = StillObserver as unknown as typeof IntersectionObserver;
}

// connection() needs a page request; tests call the server helpers without one. The rest of next/server stays real.
vi.mock("next/server", async (real) => ({ ...(await real<typeof import("next/server")>()), connection: async () => undefined }));
