import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { type Hands, pearlHands } from "./pearl-hands";
import { type Grip, NO_PUSH, type Push } from "./strand";

/** Everything left of 100 is a lamp, everything from 100 to 200 a string, and the rest is open. */
const find = (x: number): Grip | null => (x < 100 ? { strand: 0, pearl: 9, dx: 0, dy: 0, firm: true } : x < 200 ? { strand: 0, pearl: 4, dx: 0, dy: 0, firm: false } : null);

let area: HTMLElement;
let push: Push;
let hands: Hands;
beforeEach(() => {
  area = document.createElement("div");
  area.innerHTML = '<a href="/shop">Shop</a><canvas></canvas>';
  document.body.append(area);
  push = { ...NO_PUSH };
  hands = pearlHands(area, area.querySelector("canvas")!, push, find);
});
afterEach(() => {
  hands.dispose();
  area.remove();
});

const send = (type: string, x: number, y: number, when: number, { id = 1, others = 0, on = area }: { id?: number; others?: number; on?: Element } = {}) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const touch = { identifier: id, clientX: x, clientY: y };
  Object.defineProperties(e, { changedTouches: { value: [touch] }, touches: { value: Array(others + 1).fill(touch) }, timeStamp: { value: when } });
  on.dispatchEvent(e);
  return e;
};
const mouse = (type: string, x: number, y: number, buttons: number, on: EventTarget = area) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, buttons });
  Object.defineProperty(e, "pointerType", { value: "mouse" });
  on.dispatchEvent(e);
};

describe("a hand among the pearls", () => {
  it.each([
    ["a quick swipe up from a string", 150, 0, -20, 30, false],
    ["a quick swipe up from a lamp", 50, 0, -20, 30, false],
    ["a sideways pull on a string", 150, 20, 4, 30, true],
    ["a sideways pull on a lamp", 50, 20, 4, 30, true],
    ["a lamp pressed first and then pulled down", 50, 0, 20, 300, true],
    ["a string pressed first and then swiped down", 150, 0, 20, 300, false],
    ["a sideways move in the open", 300, 20, 0, 30, false],
  ])("%s", (_, x, dx, dy, after, holds) => {
    send("touchstart", x, 200, 1000);
    const move = send("touchmove", x + dx, 200 + dy, 1000 + after);
    expect(!!push.hold).toBe(holds);
    // The page scrolls exactly when nothing is held.
    expect(move.defaultPrevented).toBe(holds);
    send("touchend", x + dx, 200 + dy, 1100 + after);
    expect(push.hold).toBeNull();
  });

  it("keeps to its first finger, and starts anew when that one was lost", () => {
    send("touchstart", 50, 200, 1000);
    send("touchmove", 70, 200, 1030);
    send("touchstart", 300, 200, 1040, { id: 2, others: 1 });
    send("touchend", 300, 200, 1050, { id: 2 });
    expect(push.hold).not.toBeNull();
    send("touchstart", 300, 200, 2000, { id: 3 });
    expect(push.hold).toBeNull();
  });

  it("leaves a link its press, and lets go when the button was let go unheard", () => {
    const link = area.querySelector("a")!;
    mouse("pointerdown", 50, 200, 1, link);
    expect(push.hold).toBeNull();
    mouse("pointerdown", 50, 200, 1);
    mouse("pointermove", 60, 200, 1, window);
    expect(push.hold).not.toBeNull();
    hands.point();
    expect(area.style.cursor).toBe("grabbing");
    mouse("pointermove", 300, 200, 0, window);
    hands.point();
    expect(push.hold).toBeNull();
    expect(area.style.cursor).toBe("");
  });

  it("follows the pointer smoothly and never faster than a hand", () => {
    mouse("pointermove", 100, 100, 0, window);
    for (let i = 0; i < 240; i++) hands.follow(1 / 240);
    mouse("pointermove", 1100, 100, 0, window);
    hands.follow(1 / 240);
    expect(Math.hypot(push.hx, push.hy)).toBeLessThan(2601);
  });
});
