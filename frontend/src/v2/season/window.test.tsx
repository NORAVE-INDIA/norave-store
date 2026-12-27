import { existsSync } from "node:fs";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { seasonSchema } from "@/lib/api/season";
import { setFestiveLights } from "@/lib/season-lights";
import { showLook } from "@/lib/season-look";
import { setThemePreference } from "@/lib/theme/theme-store";

import { SeasonSwitch } from "./season-switch";
import { SeasonHat, SeasonWindow } from "./window";

const can = vi.hoisted(() => ({ draw: true, reduced: false }));
const scene = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => <div data-testid="hat" /> }));
vi.mock("@/lib/three/can-draw-3d", () => ({ canDraw3D: () => can.draw }));
vi.mock("@/lib/use-after-paint", () => ({ useAfterPageLoad: () => true }));
vi.mock("motion/react", async (real) => ({ ...(await real<object>()), useReducedMotion: () => can.reduced }));
vi.mock("./window-scene", () => ({ createWindow: scene.create }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/track", () => ({ track }));

const season = (over: object = {}) => seasonSchema.parse({ look: "christmas", ...over });
const image = { alt: "", width: 640, height: 400, sources: [{ width: 640, src: "https://media.example.test/belt.webp" }] };
const belt = { slug: "black-belt", name: "Black Belt", image, shift_x: 2, shift_y: 8 };
const open = (s = season(), piece?: typeof belt) =>
  render(
    <SeasonWindow season={s} piece={piece}>
      <SeasonHat season={s} />
    </SeasonWindow>,
  );
const picture = () => document.querySelector('[style*="christmas-light-phone"]');
/** Long enough for the scene's file to have been asked for, had it been. */
const settled = () => act(() => new Promise((r) => setTimeout(r, 50)));

beforeEach(() => {
  Object.assign(can, { draw: true, reduced: false });
  scene.create.mockReset().mockResolvedValue({ play: vi.fn(), dispose: vi.fn() });
  sessionStorage.clear();
  localStorage.clear();
  setFestiveLights(true);
  showLook(null);
  setThemePreference("light");
});

describe("the season's window (W3)", () => {
  it("shows the still picture at once, the 3D after it, and no everyday hat", async () => {
    const { unmount } = open();
    expect(picture()).toBeInTheDocument();
    expect(screen.queryByTestId("hat")).toBeNull();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    expect(scene.create.mock.calls[0][1]).toMatchObject({ look: "christmas", theme: "light", hat: true });
    await settled();
    const made = await scene.create.mock.results[0].value;
    unmount();
    expect(made.dispose).toHaveBeenCalledTimes(1);
  });

  it("clears away a scene that was still being made when the shopper left", async () => {
    const dispose = vi.fn();
    let done: (made: unknown) => void = () => {};
    scene.create.mockReturnValue(new Promise((r) => (done = r)));
    const { unmount } = open();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    unmount();
    done({ play: vi.fn(), dispose });
    await waitFor(() => expect(dispose).toHaveBeenCalledTimes(1));
  });

  it.each([
    ["less motion asked for", () => (can.reduced = true), {}],
    ["no 3D on this device", () => (can.draw = false), {}],
    ["Quiet picked in Mission Control", () => {}, { strength: "quiet" }],
    ["a device that could not keep up before", () => sessionStorage.setItem("norave-window-still", "1"), {}],
  ])("keeps to the picture with %s", async (_, set, over) => {
    set();
    open(season(over));
    await settled();
    const quiet = "strength" in over ? "-quiet" : "";
    for (const [name, file] of [["--day-phone", `light${quiet}-phone`], ["--day-computer", `light${quiet}-computer`], ["--night-phone", `dark${quiet}-phone`], ["--night-computer", `dark${quiet}-computer`]]) {
      expect(document.querySelector<HTMLElement>(`[style*="--day-phone"]`)?.style.getPropertyValue(name)).toBe(`url(/brand/season/christmas-${file}.webp)`);
      expect(existsSync(`public/brand/season/christmas-${file}.webp`)).toBe(true);
    }
    expect(scene.create).not.toHaveBeenCalled();
  });

  it("shows the picture again and draws a new scene when the page comes back from out of sight", async () => {
    const plays: ReturnType<typeof vi.fn>[] = [];
    scene.create.mockImplementation(async (_, o: { onReady: () => void }) => {
      const play = vi.fn();
      plays.push(play);
      setTimeout(o.onReady, 0);
      return { play, dispose: vi.fn() };
    });
    const still = () => document.querySelector<HTMLElement>('[style*="--day-phone"]')!;
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <SeasonWindow season={season()}>words</SeasonWindow>
      </Activity>
    );
    const { rerender } = render(page("visible"));
    await waitFor(() => expect(plays[0]).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => expect(still().style.opacity).toBe("0"), { timeout: 3000 });
    rerender(page("hidden"));
    scene.create.mockReturnValue(new Promise(() => {}));
    rerender(page("visible"));
    await waitFor(() => expect(still().style.opacity).toBe("1"), { timeout: 3000 });
  });

  it("keeps the picture, and remembers, when the 3D fails", async () => {
    scene.create.mockRejectedValue(new Error("no context"));
    open();
    await waitFor(() => expect(sessionStorage.getItem("norave-window-still")).toBe("1"));
    expect(picture()).toBeInTheDocument();
  });

  it("stands the picked piece on the ledge as a link to its page, over a window without the hat", async () => {
    open(season(), belt);
    expect(screen.getByRole("link", { name: "Black Belt" })).toHaveAttribute("href", "/products/black-belt");
    expect(document.querySelector('[style*="christmas-light-ledge-phone"]')).toBeInTheDocument();
    expect(picture()).toBeNull();
    await waitFor(() => expect(scene.create.mock.calls[0]?.[1]).toMatchObject({ hat: false }));
    act(() => setFestiveLights(false));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Black Belt" })).toBeNull());
    expect(screen.getByTestId("hat")).toBeInTheDocument();
  });

  it("brings the house hat back when the piece's photo will not load", async () => {
    open(season(), belt);
    fireEvent.error(document.querySelector("a img") as Element);
    expect(picture()).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("link")).toBeNull());
    await waitFor(() => expect(scene.create.mock.calls.at(-1)?.[1]).toMatchObject({ hat: true }));
  });

  it("gives the everyday hat back to a shopper who switches the lights off, and when the season ends", async () => {
    open();
    act(() => setFestiveLights(false));
    expect(screen.getByTestId("hat")).toBeInTheDocument();
    await waitFor(() => expect(picture()).toBeNull());
    expect(localStorage.getItem("norave-lights")).toBe("off");
    act(() => setFestiveLights(true));
    expect(picture()).toBeInTheDocument();
    act(() => showLook("off"));
    expect(screen.getByTestId("hat")).toBeInTheDocument();
  });
});

describe("midnight (W5)", () => {
  type Made = { look: string; turn: string | null; onRise: () => void; onEnd: (early: boolean) => void; onReady: () => void };
  const made = (n: number) => scene.create.mock.calls[n][1] as Made;
  const TURN = Date.parse("2027-01-01T00:00:00+05:30");
  const dates = { christmas: { from: "2026-12-20T00:00:00+05:30", to: "2026-12-31T23:59:00+05:30" }, new_year: { from: "2027-01-01T00:00:00+05:30", to: "2027-01-06T23:59:00+05:30" } };
  const year = (over: object = {}) => seasonSchema.parse({ look: "dates", ...dates, midnight: { on: true, product: "" }, ...over });
  /** A home page open at Christmas, with the opening's words inside the window as the store draws them. */
  const evening = (s = year()) => {
    act(() => showLook("christmas"));
    return render(
      <SeasonWindow season={s}>
        <SeasonSwitch season={s} words={{ christmas: <p>The night before</p>, new_year: <p>A new year</p> }} />
      </SeasonWindow>,
    );
  };
  /** The look changes, `late` after midnight by the server's time. */
  const strikes = (late = 0) => act(() => showLook("new_year", "", TURN + late));

  it("turns the window for someone here as the year turns, and the words wait for its new lights", async () => {
    evening();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    expect(made(0)).toMatchObject({ look: "christmas", turn: null });
    strikes();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(2));
    expect(made(1)).toMatchObject({ look: "new_year", turn: "midnight" });
    // The new window opens as the Christmas one, picture and words.
    expect(document.querySelector('[style*="new-year-light-phone"]')).toBeNull();
    await settled();
    expect(screen.getByText("The night before")).toBeInTheDocument();
    act(() => made(1).onRise());
    expect(await screen.findByText("A new year", {}, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("The night before")).toBeNull(), { timeout: 3000 });
  });

  it.each([
    ["seen", false],
    ["skipped", true],
  ])("counts the moment as %s once it is over (W6)", async (step, early) => {
    track.mockReset();
    evening();
    strikes();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(2));
    expect(track).not.toHaveBeenCalled();
    act(() => made(1).onEnd(early));
    expect(track.mock.calls).toEqual([["midnight", { step }]]);
  });

  it("shows the New Year's own picture under the scene once its turn has begun, and remembers the year", async () => {
    scene.create.mockImplementation(async (_, o: Made) => {
      setTimeout(o.onReady, 0);
      return { play: vi.fn(), dispose: vi.fn() };
    });
    evening();
    strikes();
    await waitFor(() => expect(document.querySelector('[style*="new-year-light-phone"]')).toBeInTheDocument(), { timeout: 3000 });
    expect(localStorage.getItem("norave-new-year")).toBe(String(TURN));
  });

  it.each([
    ["the switch off in Mission Control", () => {}, { midnight: { on: false, product: "" } }],
    ["less motion asked for", () => (can.reduced = true), {}],
    ["Quiet picked in Mission Control", () => {}, { strength: "quiet" }],
  ])("changes plainly, words at once, with %s", async (_, set, over) => {
    set();
    evening(year(over));
    await settled();
    strikes();
    expect(await screen.findByText("A new year", {}, { timeout: 3000 })).toBeInTheDocument();
    await settled();
    expect(scene.create.mock.calls.every(([, o]) => !(o as Made).turn)).toBe(true);
    expect(document.querySelector('[style*="new-year-light"]')).toBeInTheDocument();
  });

  it.each([
    ["on a page kept from before midnight and opened later", () => strikes(20 * 60_000)],
    [
      "on a page out of sight as the year turned",
      () => {
        const sight = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
        strikes();
        sight.mockRestore();
      },
    ],
  ])("changes plainly %s", async (_, turnsLate) => {
    evening();
    turnsLate();
    expect(await screen.findByText("A new year", {}, { timeout: 3000 })).toBeInTheDocument();
    await settled();
    expect(scene.create.mock.calls.every(([, o]) => (o as Made).turn !== "midnight")).toBe(true);
  });

  it("changes plainly when the look is put on by hand", async () => {
    evening(year({ look: "christmas" }));
    strikes();
    expect(await screen.findByText("A new year", {}, { timeout: 3000 })).toBeInTheDocument();
    await settled();
    expect(scene.create.mock.calls.every(([, o]) => (o as Made).turn !== "midnight")).toBe(true);
  });

  it("fades to the New Year's picture when the turning scene fails before it shows", async () => {
    evening();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    scene.create.mockRejectedValue(new Error("no file"));
    strikes();
    // Both pictures at once, the new one coming in over the old, then the new one alone.
    await waitFor(() => expect(document.querySelectorAll('[style*="-light-phone"]').length).toBeGreaterThan(1), { timeout: 3000 });
    await waitFor(() => expect(document.querySelector('[style*="christmas-light-phone"]')).toBeNull(), { timeout: 3000 });
    expect(document.querySelector('[style*="new-year-light-phone"]')).toHaveStyle({ opacity: "1" });
    expect(await screen.findByText("A new year", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("plays in every preview and leaves nothing on the device", async () => {
    window.history.replaceState(null, "", "/preview?look=new_year");
    localStorage.setItem("norave-new-year", String(TURN));
    act(() => setThemePreference("dark"));
    act(() => showLook("new_year"));
    render(<SeasonWindow season={year()}>words</SeasonWindow>);
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    expect(made(0).turn).toBe("wave");
    await settled();
    expect(localStorage.getItem("norave-new-year")).toBe(String(TURN));
    window.history.replaceState(null, "", "/");
  });

  it("never leaves the old words behind when the turn is cut short", async () => {
    evening();
    strikes();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(2));
    await settled();
    expect(screen.getByText("The night before")).toBeInTheDocument();
    act(() => setThemePreference("dark"));
    expect(await screen.findByText("A new year", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("sends a wave through the lights once for a later visitor in the dark window, and never again that year", async () => {
    scene.create.mockImplementation(async (_, o: Made) => {
      setTimeout(o.onReady, 0);
      return { play: vi.fn(), dispose: vi.fn() };
    });
    act(() => setThemePreference("dark"));
    act(() => showLook("new_year"));
    const first = render(<SeasonWindow season={year()}>words</SeasonWindow>);
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    expect(made(0)).toMatchObject({ look: "new_year", turn: "wave" });
    // A later visitor's short wave is not the moment itself.
    track.mockReset();
    act(() => made(0).onEnd(false));
    expect(track).not.toHaveBeenCalled();
    await waitFor(() => expect(localStorage.getItem("norave-new-year")).toBe(String(TURN)), { timeout: 3000 });
    first.unmount();
    render(<SeasonWindow season={year()}>words</SeasonWindow>);
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(2));
    expect(made(1)).toMatchObject({ look: "new_year", turn: null });
  });

  it.each([
    ["by day, where there are no lights to brighten", "light", {}],
    ["with the switch off", "dark", { midnight: { on: false, product: "" } }],
  ] as const)("plays nothing for a later visitor %s", async (_, theme, over) => {
    act(() => setThemePreference(theme));
    act(() => showLook("new_year"));
    render(<SeasonWindow season={year(over)}>words</SeasonWindow>);
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    expect(made(0).turn).toBeNull();
    await settled();
    expect(localStorage.getItem("norave-new-year")).toBeNull();
  });
});
