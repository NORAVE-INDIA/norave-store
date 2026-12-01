import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { storeUrl } from "./store-url";

// Behind the host a request only knows the server's inside address; a redirect built on it sent shoppers to a dead
// page on staging and production (2 Dec 2026).
const inside = new NextRequest("https://0.0.0.0:8080/orders/NRV-1001/invoice");

describe("storeUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the store's public address on a built store", () => {
    vi.stubEnv("NODE_ENV", "production");
    const u = storeUrl("/sign-in?next=%2Faccount", inside);
    expect(u.host).not.toBe("0.0.0.0:8080");
    expect(u.pathname + u.search).toBe("/sign-in?next=%2Faccount");
  });

  it("keeps the address the page was opened on while developing", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(storeUrl("/sign-in", new NextRequest("http://192.168.1.20:3100/account")).href).toBe("http://192.168.1.20:3100/sign-in");
  });

  it("leaves an outside address as it is", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(storeUrl("https://www.instagram.com/norave.india", inside).href).toBe("https://www.instagram.com/norave.india");
  });
});
