import { describe, expect, it, vi } from "vitest";

import type { Section } from "@/lib/api/sections";

const preview = vi.hoisted(() => ({ design: "current", state: "ready", live: "current" }));
const SECTIONS: Section[] = [{ type: "band", id: "b" }];
vi.mock("@/lib/api/preview", () => ({
  loadPreview: vi.fn(async () =>
    preview.state === "ready" ? { state: "ready", site: { design: preview.design, notify: {} }, home: SECTIONS, back: null } : { state: preview.state },
  ),
}));
vi.mock("@/lib/api/site", () => ({
  loadSite: vi.fn(async () => ({ state: "ready", site: { design: preview.live, theme: { accent: "red" } } })),
}));
vi.mock("@/components/layout/site-shell", () => ({ StatusLook: () => null }));
vi.mock("@/components/layout/site-frame", () => ({ SiteFrame: () => null }));
vi.mock("@/components/sections/section-list", () => ({ SectionList: () => null }));
vi.mock("@/v2/home/v2-home", () => ({ V2Home: () => null }));

import { StatusPage } from "@/components/layout/status-page";
import { SectionList } from "@/components/sections/section-list";
import { V2Home } from "@/v2/home/v2-home";

import PreviewPage from "./page";

type El = { type: unknown; props: { v2?: boolean; page?: string; children?: El | El[] } };
const frame = async () => {
  const page = (await PreviewPage({ searchParams: Promise.resolve({ t: "x" }) } as never)) as El;
  return (page.props.children as El[])[1];
};

describe("the draft preview", () => {
  it.each(["team", "everyone"])("draws the new store when the draft's switch is %s", async (design) => {
    preview.design = design;
    const f = await frame();
    expect(f.props.v2).toBe(true);
    expect((f.props.children as El).type).toBe(V2Home);
    expect((f.props.children as El).props.page).toBe("");
  });

  it("draws today's store when the switch is off", async () => {
    preview.design = "current";
    const f = await frame();
    expect(f.props.v2).toBe(false);
    expect((f.props.children as El).type).toBe(SectionList);
  });

  it.each([
    ["ended", "everyone", true],
    ["unavailable", "team", true],
    ["ended", "current", false],
  ])("says the preview %s in the look of the live store's switch (%s)", async (state, live, v2) => {
    Object.assign(preview, { state, live });
    const page = (await PreviewPage({ searchParams: Promise.resolve({ t: "x" }) } as never)) as El;
    const status = (page.props.children as El[])[1];
    expect(status.type).toBe(StatusPage);
    expect(status.props.v2).toBe(v2);
    Object.assign(preview, { state: "ready", live: "current" });
  });
});
