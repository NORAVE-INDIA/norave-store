import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { seasonSchema } from "@/lib/api/season";
import type { Season } from "@/lib/season";
import { lookSince, useSeasonLook } from "@/lib/season-look";

import { glowOn, SeasonMark } from "./season-mark";

const HOUR = 3_600_000;
const MIDNIGHT = Date.parse("2026-12-31T18:30:00Z");
const DATES = {
  christmas: { from: "2026-12-19T18:30:00Z", to: "2026-12-31T18:29:00Z" },
  new_year: { from: "2026-12-31T18:30:00Z", to: "2027-01-10T18:29:00Z" },
};
const season = (look: string, at: number): Season => ({ ...seasonSchema.parse({ look, ...DATES }), at });

let ask: ReturnType<typeof vi.fn>;
const says = (now: number) => ask.mockResolvedValue({ ok: true, json: async () => ({ now }) });
const look = () => document.querySelector("[data-season]")?.getAttribute("data-season") ?? "off";
const show = async (s: Season) => {
  render(<SeasonMark season={s} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
};
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  ask = vi.fn();
  vi.stubGlobal("fetch", ask);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Something festive elsewhere on the page. */
const Follower = () => <p data-testid="follower">{useSeasonLook("off")}</p>;

describe("SeasonMark (W2)", () => {
  it("says when the look began: midnight for someone here, and how late for a page kept or a phone that slept (W5)", async () => {
    says(MIDNIGHT - 60_000);
    const here = render(<SeasonMark season={season("dates", MIDNIGHT - 60_000)} />);
    await pass(61_000);
    expect(look()).toBe("new_year");
    expect(lookSince()).toBe(MIDNIGHT);
    here.unmount();

    // Kept from before midnight, opened twenty minutes after it.
    says(MIDNIGHT + 20 * 60_000);
    const kept = render(<SeasonMark season={season("dates", MIDNIGHT - 60_000)} />);
    await pass(0);
    expect(look()).toBe("new_year");
    expect(lookSince()).toBe(MIDNIGHT + 20 * 60_000);
    kept.unmount();

    // Asleep over midnight: the timer runs only when the phone wakes, two hours on.
    says(MIDNIGHT - 60_000);
    render(<SeasonMark season={season("dates", MIDNIGHT - 60_000)} />);
    await pass(0);
    vi.setSystemTime(Date.now() + 2 * HOUR);
    await pass(61_000);
    expect(look()).toBe("new_year");
    expect(lookSince()).toBeGreaterThan(MIDNIGHT + HOUR);
  });

  it("is the one clock: the rest of the page and the evening theme change with it, and end with it (W3)", async () => {
    says(MIDNIGHT - 60_000);
    const s = { ...season("dates", MIDNIGHT - 60_000), evening: true };
    const { rerender } = render(
      <>
        <SeasonMark season={s} />
        <Follower />
      </>,
    );
    await pass(0);
    expect(screen.getByTestId("follower")).toHaveTextContent("christmas");
    expect(document.documentElement.dataset.theme).toBe("dark");
    await pass(61_000);
    expect(screen.getByTestId("follower")).toHaveTextContent("new_year");
    rerender(
      <>
        <SeasonMark season={{ ...s, look: "off" }} />
        <Follower />
      </>,
    );
    expect(screen.getByTestId("follower")).toHaveTextContent("off");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("marks nothing on the everyday store and never asks", async () => {
    await show(season("off", MIDNIGHT));
    await pass(48 * HOUR);
    expect(look()).toBe("off");
    expect(ask).not.toHaveBeenCalled();
  });

  it("marks a look put on by hand and never asks", async () => {
    await show(season("christmas", MIDNIGHT + HOUR));
    expect(look()).toBe("christmas");
    expect(ask).not.toHaveBeenCalled();
  });

  it("puts a page kept from before midnight right at once", async () => {
    says(MIDNIGHT + 60_000);
    await show(season("dates", MIDNIGHT - HOUR / 2));
    expect(ask).toHaveBeenCalledWith("/api/time", { cache: "no-store" });
    expect(look()).toBe("new_year");
  });

  it("changes on the stroke of midnight in a page left open", async () => {
    says(MIDNIGHT - 60_000);
    await show(season("dates", MIDNIGHT - 60_000));
    await pass(59_000);
    expect(look()).toBe("christmas");
    await pass(1_000);
    expect(look()).toBe("new_year");
  });

  it("waits quietly far from a change, then checks the time an hour before", async () => {
    await show(season("dates", MIDNIGHT - 5 * HOUR));
    expect(ask).not.toHaveBeenCalled();
    says(MIDNIGHT - HOUR);
    await pass(4 * HOUR);
    expect(ask).toHaveBeenCalledTimes(1);
    await pass(HOUR);
    expect(look()).toBe("new_year");
  });

  it("keeps the look it has when the time cannot be read, and tries again", async () => {
    ask.mockRejectedValueOnce(new Error("offline"));
    await show(season("dates", MIDNIGHT - HOUR / 2));
    expect(look()).toBe("christmas");
    says(MIDNIGHT + 1);
    await pass(60_000);
    expect(look()).toBe("new_year");
  });

  it("checks again when a phone wakes after the change", async () => {
    await show(season("dates", MIDNIGHT - 5 * HOUR));
    says(MIDNIGHT + HOUR);
    // Asleep: the clock moves on, the timers do not.
    vi.setSystemTime(Date.now() + 6 * HOUR);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await pass(0);
    expect(look()).toBe("new_year");
  });

  it("never goes back to the old look when the next page was kept from before midnight", async () => {
    const { rerender } = render(<SeasonMark season={season("dates", MIDNIGHT + HOUR)} />);
    says(MIDNIGHT + 2 * HOUR);
    rerender(<SeasonMark season={season("dates", MIDNIGHT - 5 * HOUR)} />);
    expect(look()).toBe("new_year");
    // And a newer page is believed at once.
    rerender(<SeasonMark season={season("dates", Date.parse("2027-01-11T00:00:00Z"))} />);
    expect(look()).toBe("off");
  });

  it("stops when it leaves", async () => {
    const { unmount } = render(<SeasonMark season={season("dates", MIDNIGHT - 5 * HOUR)} />);
    unmount();
    await pass(5 * HOUR);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("glowOn (W4)", () => {
  const all = { home: true, rail: true, product: true, buttons: true, header: true };

  it("lights nothing on the everyday store or anywhere in checkout", () => {
    expect(glowOn("/", "off", { where: all, strength: "full" })).toBe("");
    for (const path of ["/checkout", "/checkout/pay", "/v2/checkout"]) expect(glowOn(path, "christmas", { where: all, strength: "full" })).toBe("");
    expect(glowOn("/checkout-help", "christmas", { where: all, strength: "full" })).not.toBe("");
  });

  it("names the look, only the places switched on, and quiet last", () => {
    expect(glowOn("/", "new_year", { where: { ...all, rail: false }, strength: "quiet" })).toBe("new_year home product buttons header quiet");
  });
});

