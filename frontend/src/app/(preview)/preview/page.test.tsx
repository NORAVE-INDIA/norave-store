import { afterEach, describe, expect, it, vi } from "vitest";

import type { Section } from "@/lib/api/sections";

const preview = vi.hoisted(() => ({ design: "current", state: "ready", live: "current" }));
const SECTIONS: Section[] = [{ type: "band", id: "b" }];
const HERS: Section[] = [{ type: "band", id: "hers" }];
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/api/preview", () => ({
  loadPreview: vi.fn(async () =>
    preview.state === "ready" ? { state: "ready", site: { design: preview.design, notify: {}, women: { state: "off" }, season: {} }, home: SECTIONS, women: HERS, back: null } : { state: preview.state },
  ),
}));
vi.mock("@/lib/api/site", () => ({
  loadSite: vi.fn(async () => ({ state: "ready", site: { design: preview.live, theme: { accent: "red" } } })),
}));
vi.mock("@/components/layout/site-frame", () => ({ SiteFrame: () => null, siteStyleCSS: () => null }));
vi.mock("@/components/sections/section-list", () => ({ SectionList: () => null }));
vi.mock("@/v2/home/v2-home", () => ({ V2Home: () => null }));

import { StatusPage } from "@/components/layout/status-page";
import { SectionList } from "@/components/sections/section-list";
import { V2Home } from "@/v2/home/v2-home";

import PreviewPage from "./page";

type El = { type: unknown; props: { v2?: boolean; page?: string; side?: string; sections?: Section[]; children?: El | El[] } };
const frame = async (asked: Record<string, string> = {}) => {
  const page = (await PreviewPage({ searchParams: Promise.resolve({ t: "x", ...asked }) } as never)) as El;
  return (page.props.children as El[])[1];
};

describe("the draft preview", () => {
  afterEach(() => Object.assign(preview, { design: "current", state: "ready", live: "current" }));

  it.each(["team", "everyone"])("draws the new store when the draft's switch is %s", async (design) => {
    preview.design = design;
    const f = await frame();
    expect(f.props.v2).toBe(true);
    expect((f.props.children as El).type).toBe(V2Home);
    expect((f.props.children as El).props.page).toBe("");
  });

  it("draws the women's front page when asked, even while her side is off", async () => {
    preview.design = "everyone";
    const hers = (await frame({ for: "women" })).props.children as El;
    expect([hers.props.side, hers.props.sections]).toEqual(["women", HERS]);
    const his = (await frame()).props.children as El;
    expect([his.props.side, his.props.sections]).toEqual([undefined, SECTIONS]);
  });

  it("draws today's store when the switch is off", async () => {
    preview.design = "current";
    const f = await frame();
    expect(f.props.v2).toBe(false);
    expect((f.props.children as El).type).toBe(SectionList);
  });

  it.each([
    ["ended", "everyone", true],
    ["unavailable", "everyone", true],
    // An old link proves nothing, so a store shown only to the team keeps it in today's look.
    ["ended", "team", false],
    ["ended", "current", false],
  ])("says the preview %s in the look the live store shows everyone (%s)", async (state, live, v2) => {
    Object.assign(preview, { state, live });
    const page = (await PreviewPage({ searchParams: Promise.resolve({ t: "x" }) } as never)) as El;
    const status = (page.props.children as El[]).find((c) => c.type === StatusPage);
    expect(status?.props.v2).toBe(v2);
  });
});
