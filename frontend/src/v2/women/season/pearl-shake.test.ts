import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pearlShake } from "./pearl-shake";
import { NO_PUSH, type Push } from "./strand";

let area: HTMLElement;
let push: Push;
let stop = () => {};
let when = 0;
beforeEach(() => {
  area = document.createElement("div");
  push = { ...NO_PUSH };
  when = 0;
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});
const tell = (x: number | null, y: number | null, times = 1) => {
  for (let i = 0; i < times; i++) {
    const e = new Event("devicemotion");
    when += 16;
    Object.defineProperties(e, { accelerationIncludingGravity: { value: { x, y, z: 4 } }, timeStamp: { value: when } });
    window.dispatchEvent(e);
  }
};

describe("a phone being shaken", () => {
  it.each([["as Android counts", 1], ["as an iPhone counts", -1]])("throws the pearls the other way and lets them hang straight again, %s", (_, way) => {
    stop = pearlShake(area, push);
    tell(0, 8 * way, 10);
    expect(push.shakeX).toBeCloseTo(0);
    // Pushed to the right: what hangs is left behind.
    tell(10 * way, 8 * way);
    expect(push.shakeX).toBeLessThan(-1000);
    // Jerked down: everything is thrown up.
    tell(0, -2 * way);
    expect(push.shakeY).toBeLessThan(-1000);
    // Held tipped over, they are back in their place after a while.
    tell(4 * way, 8 * way, 500);
    expect(Math.abs(push.shakeX)).toBeLessThan(5);
  });

  it("feels the hardest shake only so much, and nothing from a computer", () => {
    stop = pearlShake(area, push);
    tell(null, null);
    expect(push.shakeX).toBe(0);
    tell(0, 9);
    tell(300, -200);
    expect(Math.hypot(push.shakeX, push.shakeY)).toBeLessThan(3800);
  });

  it("asks an iPhone's owner once, only after they held a pearl", () => {
    const ask = vi.fn(() => Promise.resolve("denied" as const));
    vi.stubGlobal("DeviceMotionEvent", { requestPermission: ask });
    stop = pearlShake(area, push);
    area.dispatchEvent(new Event("touchend"));
    expect(ask).not.toHaveBeenCalled();
    push.hold = { bow: 0, dx: 0, dy: 0, firm: true };
    area.dispatchEvent(new Event("touchend"));
    area.dispatchEvent(new Event("touchend"));
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
