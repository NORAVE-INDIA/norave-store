import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { API_URL_INTERNAL: "http://api.test", ORIGIN_SECRET: "" } }));

import { POST } from "./route";

const TOKEN = "a".repeat(43);
const fetchMock = vi.fn();
const own = { "sec-fetch-site": "same-origin" };
const post = (token: string, headers: Record<string, string> = own) =>
  POST(new Request(`http://localhost:3100/api/unsubscribe/${token}`, { method: "POST", headers }), { params: Promise.resolve({ token }) });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("POST /api/unsubscribe/[token]", () => {
  it("refuses a token of the wrong shape and asks the API nothing", async () => {
    expect((await post("short")).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // The page sends no referrer, so an older Safari posts the form with Origin "null" and no Sec-Fetch-Site. The
  // token alone is the key, as it is for a mail app's one click unsubscribe.
  it("unsubscribes from a browser that does not say where the form came from", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    expect((await post(TOKEN, { origin: "null" })).headers.get("location")).toBe(`http://localhost:3100/unsubscribe/${TOKEN}`);
  });

  it("unsubscribes and lands back on the page", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    const res = await post(TOKEN);
    expect(fetchMock.mock.calls[0][0].toString()).toBe(`http://api.test/v1/unsubscribe/${TOKEN}`);
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`http://localhost:3100/unsubscribe/${TOKEN}`);
  });

  it("sends a link the API does not know back to the page, which says so", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 404 }));
    expect((await post(TOKEN)).headers.get("location")).toBe(`http://localhost:3100/unsubscribe/${TOKEN}`);
  });

  it.each([
    ["the API fails", () => fetchMock.mockResolvedValue(new Response("{}", { status: 500 }))],
    ["too many tries", () => fetchMock.mockResolvedValue(new Response("{}", { status: 429 }))],
    ["the API cannot be reached", () => fetchMock.mockRejectedValue(new TypeError("down"))],
  ])("says it did not go through when %s", async (_n, arrange) => {
    arrange();
    expect((await post(TOKEN)).headers.get("location")).toBe(`http://localhost:3100/unsubscribe/${TOKEN}?failed=1`);
  });
});
