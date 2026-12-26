import { existsSync } from "node:fs";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { seasonSchema } from "@/lib/api/season";
import { setFestiveLights } from "@/lib/season-lights";
import { showLook } from "@/lib/season-look";

import { SeasonHat, SeasonWindow } from "./window";

const can = vi.hoisted(() => ({ draw: true, reduced: false }));
const scene = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/components/brand/hat-hero", () => ({ HatHero: () => <div data-testid="hat" /> }));
vi.mock("@/lib/three/can-draw-3d", () => ({ canDraw3D: () => can.draw }));
vi.mock("@/lib/use-after-paint", () => ({ useAfterPageLoad: () => true }));
vi.mock("motion/react", async (real) => ({ ...(await real<object>()), useReducedMotion: () => can.reduced }));
vi.mock("./window-scene", () => ({ createWindow: scene.create }));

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
