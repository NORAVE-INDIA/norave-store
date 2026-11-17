import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }) }));

import { NextRequest } from "next/server";

import { POST } from "./route";

const BATCH = JSON.stringify({ events: [{ name: "page_view", path: "/", at: "2026-11-16T10:00:00.000Z" }] });
const req = (headers: Record<string, string>) => new NextRequest("http://localhost:3100/api/events", { method: "POST", headers, body: BATCH });

afterEach(() => vi.unstubAllGlobals());

describe("POST /api/events", () => {
  it.each([
    ["a beacon from another site", { "sec-fetch-site": "cross-site", "content-type": "text/plain" }],
    ["another site sending JSON", { "sec-fetch-site": "cross-site", "content-type": "application/json" }],
    ["this site sending plain text", { "sec-fetch-site": "same-origin", "content-type": "text/plain" }],
  ])("refuses %s and counts nothing", async (_n, headers) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(req(headers))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes this site's own batch on with the shopper's address", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ visit: "" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await POST(req({ "sec-fetch-site": "same-origin", "content-type": "application/json", "x-norave-client-ip": "203.0.113.9" }));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect((fetchMock.mock.calls[0][1].headers as Record<string, string>)["x-norave-client-ip"]).toBe("203.0.113.9");
  });
});

it("reads the Worker's percent encoded city and region", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ visit: "" }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  await POST(req({ "sec-fetch-site": "same-origin", "content-type": "application/json", "cf-ipcity": encodeURIComponent("São Paulo"), "cf-region": "%E0%A4" }));
  const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string) as { visit: { city: string; region: string } };
  expect(sent.visit.city).toBe("São Paulo");
  expect(sent.visit.region).toBe("");
});
