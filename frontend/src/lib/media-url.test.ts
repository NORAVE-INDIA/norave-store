import { afterEach, describe, expect, it, vi } from "vitest";

import { throughStore } from "./media-url";

afterEach(() => vi.unstubAllEnvs());

describe("throughStore", () => {
  it("passes a media host photo through the store", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://media.example.test/");
    expect(throughStore("https://media.example.test/media/abc/v1-0a1b2c3d/45/1280.webp")).toBe("/media/media/abc/v1-0a1b2c3d/45/1280.webp");
    expect(throughStore("/media/media/abc/v1-0a1b2c3d/45/1280.webp")).toBe("/media/media/abc/v1-0a1b2c3d/45/1280.webp");
  });

  it("refuses anything else", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://media.example.test");
    expect(throughStore("https://elsewhere.test/a.webp")).toBeNull();
    expect(throughStore("https://media.example.test.evil.test/a.webp")).toBeNull();
    expect(throughStore("https://media.example.test/../a.webp")).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    expect(throughStore("https://media.example.test/a.webp")).toBeNull();
  });
});
