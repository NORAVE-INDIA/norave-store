import { describe, expect, it, vi } from "vitest";
import type { z } from "zod";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
const answer = vi.hoisted(() => ({ body: {} as unknown }));
// The real schema reads the answer, as apiGet does.
vi.mock("./client", () => ({ apiGet: async (_path: string, schema: z.ZodType) => schema.parse(answer.body) }));

import { loadArrival } from "./delivery-load";

const dates = { arrive_from: "2026-12-23", arrive_by: "2026-12-31" };

describe("loadArrival (U2)", () => {
  it("reads the dates and the working days behind them", async () => {
    answer.body = { ...dates, handling_min: 2, handling_max: 4, transit_min: 3, transit_max: 7 };
    expect(await loadArrival()).toEqual(answer.body);
  });

  it("keeps the dates when a day count is odd, and drops only that count", async () => {
    answer.body = { ...dates, handling_min: 2, handling_max: 90, transit_min: 3, transit_max: 7 };
    expect(await loadArrival()).toEqual({ ...dates, handling_min: 2, transit_min: 3, transit_max: 7 });
  });
});
