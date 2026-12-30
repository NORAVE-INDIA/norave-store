import { GRAVITY, type Push } from "./strand";

/** A real metre in the opening's own pixels, so the pearls answer a movement as strongly as they answer their own weight. */
const PX = GRAVITY / 9.81;
/** The hardest shake they feel, in metres a second squared. */
const MOST = 26;
/** How the phone is being held is forgotten this fast, in seconds: they swing as it tips over, and then hang down the page again, clear of the words. */
const USED_TO = 1.2;

/** An iPhone tells a page how it moves only after its owner said yes to Apple's own question, which has to follow a touch. Newer Androids have the same call. */
type Asks = { requestPermission?: () => Promise<"granted" | "denied"> };

/**
 * The phone itself being shaken or tipped: everything that hangs is thrown the other way, as it would be on a wall that
 * moved. Phones other than the iPhone tell at once. An iPhone asks its owner, and only one who has just held and let go
 * of a pearl is asked, so nobody meets the question on arriving. A computer never tells, and nothing happens there.
 */
export function pearlShake(area: HTMLElement, push: Push): () => void {
  const ask = (window.DeviceMotionEvent as unknown as Asks | undefined)?.requestPermission;
  let used: { x: number; y: number } | null = null;
  /** iPhones count the other way round (-1) from everyone else. */
  let way = 1;
  let when = 0;

  const onMotion = (e: DeviceMotionEvent) => {
    const { x, y } = e.accelerationIncludingGravity ?? {};
    if (typeof x !== "number" || typeof y !== "number") return;
    // Along the screen as it is turned now.
    const turned = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
    const right = x * Math.cos(turned) - y * Math.sin(turned);
    const up = x * Math.sin(turned) + y * Math.cos(turned);
    const dt = Math.min(0.1, Math.max(0, (e.timeStamp - when) / 1000));
    when = e.timeStamp;
    used ??= { x: right, y: up };
    const k = 1 - Math.exp(-dt / USED_TO);
    used.x += (right - used.x) * k;
    used.y += (up - used.y) * k;
    // A phone is held with its top up, so its own weight tells which way round it counts. One lying flat does not say.
    if (Math.abs(used.y) > 2) way = Math.sign(used.y);
    const [sx, sy] = [(used.x - right) * way, (up - used.y) * way];
    const hard = Math.max(1, Math.hypot(sx, sy) / MOST);
    push.shakeX = (sx / hard) * PX;
    push.shakeY = (sy / hard) * PX;
  };

  const heard = new AbortController();
  const { signal } = heard;
  const listen = () => {
    if (signal.aborted) return;
    // Afresh each time: one that began before the yes may never be told.
    window.removeEventListener("devicemotion", onMotion);
    window.addEventListener("devicemotion", onMotion, { signal });
  };
  listen();

  if (ask) {
    const onLift = () => {
      if (!push.hold) return;
      area.removeEventListener("touchend", onLift, true);
      ask.call(window.DeviceMotionEvent).then((said) => said === "granted" && listen(), () => {}); // Without a yes they still move under the finger.
    };
    // Before the hand lets go, while it is still known what it held.
    area.addEventListener("touchend", onLift, { signal, capture: true });
  }
  return () => heard.abort();
}
