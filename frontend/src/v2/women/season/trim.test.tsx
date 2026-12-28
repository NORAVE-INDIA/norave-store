import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { showLook } from "@/lib/season-look";

import { Curves } from "../curves";
import { CUT, threads } from "./sewn";
import { DipBow, PlateBow } from "./trim";

beforeEach(() => void vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })));
afterEach(() => {
  act(() => showLook(null));
  vi.unstubAllGlobals();
});

describe("the festive touches below her rail (W8)", () => {
  it("sews the pearls on the very line each photo is cut with", () => {
    const { container } = render(<Curves />);
    const n = (v: number) => String(v).replace(/^0/, "");
    for (const [id, cut] of [["her-curve", CUT.curve], ["her-curve-tall", CUT.tall], ["her-curve-wide", CUT.wide]] as const)
      expect(container.querySelector(`#${id} path`)?.getAttribute("d")).toContain(`M0,${n(cut.end)} C0,${n(cut.pull)} .10,0 .25,0 C.38,0 .43,${n(cut.dip)} .5,${n(cut.dip)}`);
    expect(threads("wide", 1000, 500)).toEqual(["M500,50 C430,50 380,0 250,0 C100,0 0,35 0,100", "M500,50 C570,50 620,0 750,0 C900,0 1000,35 1000,100"]);
  });

  it("ties a bow only while the season lights that place, out of the reading order", () => {
    const { container } = render(<><PlateBow /><DipBow /></>);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    act(() => showLook("christmas", "christmas home"));
    expect(container.querySelectorAll("[aria-hidden] img")).toHaveLength(1);
    act(() => showLook("new_year", "new_year home product"));
    expect(container.querySelectorAll("[aria-hidden] img")).toHaveLength(2);
  });
});
