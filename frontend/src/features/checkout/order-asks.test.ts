import { beforeEach, describe, expect, it, vi } from "vitest";

import { orderAsks } from "./order-asks";

type Read = { ok: boolean; status: number; body: unknown };
const reads = vi.hoisted(() => ({ me: null as unknown as Read, sizes: null as unknown as Read }));
vi.mock("@/lib/account-server", () => ({ callAccount: async (_m: string, path: string) => (path === "/v1/account/sizes" ? reads.sizes : reads.me) }));

const ok = (body: unknown): Read => ({ ok: true, status: 200, body });
const me = (profile: Record<string, unknown> = {}) =>
  ok({ name: "Asha", email: "asha@example.com", batch_emails: false, signed_up_at: null, needs_name: false, profile: { birth_day: 0, birth_month: 0, age_range: "", gender: "", picture: "", ...profile } });

beforeEach(() => {
  reads.me = me();
  reads.sizes = ok({ mine: {}, choices: { hats: ["7"] } });
});

const profileEmpty = async () => (await orderAsks()).profile;

describe("the profile offer on Order confirmed (U1)", () => {
  it("is true only while nothing of the profile is kept", async () => {
    expect(await profileEmpty()).toBe(true);
  });

  it.each([
    ["a picture", { picture: "set:hat" }],
    ["a birthday", { birth_day: 4, birth_month: 9 }],
    ["only a month", { birth_month: 9 }],
    ["an age range", { age_range: "25-34" }],
    ["a gender", { gender: "rather_not" }],
  ])("is false once it has %s", async (_what, profile) => {
    reads.me = me(profile);
    expect(await profileEmpty()).toBe(false);
  });

  it("is false once a size is saved", async () => {
    reads.sizes = ok({ mine: { hats: "7" }, choices: {} });
    expect(await profileEmpty()).toBe(false);
  });

  it("is false when either read fails, so the offer never shows by mistake", async () => {
    reads.sizes = { ok: false, status: 503, body: {} };
    expect(await profileEmpty()).toBe(false);
    reads.sizes = ok({ mine: {}, choices: {} });
    reads.me = { ok: false, status: 401, body: {} };
    expect(await profileEmpty()).toBe(false);
  });
});

describe("the offers box on Order confirmed (G2)", () => {
  it("asks only a shopper who has not said yes, whatever their sizes answered", async () => {
    reads.sizes = { ok: false, status: 503, body: {} };
    expect((await orderAsks()).offers).toBe(true);
    reads.me = ok({ ...(me().body as object), offers_emails: true });
    expect((await orderAsks()).offers).toBe(false);
    reads.me = { ok: false, status: 503, body: {} };
    expect((await orderAsks()).offers).toBe(false);
  });
});
