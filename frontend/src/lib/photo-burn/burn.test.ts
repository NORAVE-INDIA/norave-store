import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { type Burn, changePhoto, curve, uncurve } from "./burn";

const asked = { burn: {} as { [K in keyof Burn]: ReturnType<typeof vi.fn> } };
const change = (next: () => HTMLImageElement | null, covered = vi.fn(), soft = false) => ({
  covered,
  stop: changePhoto(asked.burn as unknown as Burn, { old: () => null, oldSmall: "/media/a.webp", small: "/media/b.webp", covered, next, soft }),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  asked.burn = { play: vi.fn(), show: vi.fn(), land: vi.fn(), turn: vi.fn(), running: vi.fn(), fade: vi.fn(), clear: vi.fn() };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("goes from a place on the curve to its progress and back", () => {
  expect([curve(0), curve(0.5), curve(1)]).toEqual([0, 0.5, 1]);
  for (const t of [0.25, 0.4, 0.5, 0.8, 1]) expect(uncurve(curve(t))).toBeCloseTo(t, 6);
});

it("starts at once and ends only when the large photo can be painted", async () => {
  const photo = new Image();
  let ready = () => {};
  photo.decode = () => new Promise<void>((go) => (ready = go));
  const { covered } = change(() => photo);
  expect(asked.burn.play).toHaveBeenCalledWith(expect.objectContaining({ hold: true }));
  expect(covered).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(5000);
  expect(asked.burn.land).not.toHaveBeenCalled();
  ready();
  await vi.advanceTimersByTimeAsync(0);
  expect(asked.burn.show).toHaveBeenCalledWith(photo);
  expect(asked.burn.land).toHaveBeenCalledOnce();
});

it("never waits for ever, and a photo that fails ends it too", async () => {
  change(() => Object.assign(new Image(), { decode: () => new Promise<void>(() => {}) }));
  await vi.advanceTimersByTimeAsync(12_000);
  expect(asked.burn.land).toHaveBeenCalledOnce();
  change(() => Object.assign(new Image(), { decode: () => Promise.reject(new Error("broken")) }));
  await vi.advanceTimersByTimeAsync(60);
  expect(asked.burn.land).toHaveBeenCalledTimes(2);
});

it("says nothing more once a newer change took over", async () => {
  const { stop } = change(() => new Image());
  stop.drop();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(asked.burn.show).not.toHaveBeenCalled();
  expect(asked.burn.land).not.toHaveBeenCalled();
});

it("only fades a backdrop, and every photo where less motion is asked for", () => {
  change(() => null, vi.fn(), true);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const { covered } = change(() => null);
  expect(covered).toHaveBeenCalledOnce();
  expect(asked.burn.fade).toHaveBeenCalledTimes(2);
  expect(asked.burn.play).not.toHaveBeenCalled();
});
