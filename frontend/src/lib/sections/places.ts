import type { Section } from "@/lib/api/sections";

/** Where on a page the one-of-a-kind things go. Each is an index into the sections, or -1 when none applies. */
export type SectionPlaces = {
  /** The first hero. */
  hero: number;
  /** The section whose heading is the page title: the first hero, or else the first text or document section that has a heading. */
  title: number;
  /** The first hero that shows the 3D hat. */
  hat: number;
  /** The first trending rail. */
  rail: number;
  /** A photo that is the very first section, so it is what shoppers see first and should load first. */
  priorityPhoto: number;
  /** A lookbook that is the very first section: its first look is what shoppers see first, so it loads first. */
  lookbook: number;
};

export function sectionPlaces(sections: Section[]): SectionPlaces {
  const hero = sections.findIndex((s) => s.type === "hero");
  return {
    hero,
    title: hero !== -1 ? hero : sections.findIndex((s) => (s.type === "text" || s.type === "document") && s.heading.trim() !== ""),
    hat: sections.findIndex((s) => s.type === "hero" && s.hat),
    rail: sections.findIndex((s) => s.type === "trending"),
    priorityPhoto: sections[0]?.type === "photo" ? 0 : -1,
    lookbook: sections[0]?.type === "lookbook" ? 0 : -1,
  };
}
