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
  it.each([
    ["a form from another site", TOKEN, { "sec-fetch-site": "cross-site" }],
    ["a token of the wrong shape", "short", own],
  ])("refuses %s and asks the API nothing", async (_n, token, headers) => {
    expect((await post(token, headers)).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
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
