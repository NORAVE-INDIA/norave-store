import type { Section } from "@/lib/api/sections";

/** Where on a page the one-of-a-kind things go. Each is an index into the sections, or -1 when none applies. */
export type SectionPlaces = {
  /** The first hero. */
  hero: number;
  /** The section whose heading is the page title: the first hero, or the first text section that has a heading when there is no hero. */
  title: number;
  /** The first hero that shows the 3D hat. */
  hat: number;
  /** The first trending rail. */
  rail: number;
  /** A photo that is the very first section, so it is what shoppers see first and should load first. */
  priorityPhoto: number;
};

export function sectionPlaces(sections: Section[]): SectionPlaces {
  const hero = sections.findIndex((s) => s.type === "hero");
  return {
    hero,
    title: hero !== -1 ? hero : sections.findIndex((s) => s.type === "text" && s.heading.trim() !== ""),
    hat: sections.findIndex((s) => s.type === "hero" && s.hat),
    rail: sections.findIndex((s) => s.type === "trending"),
    priorityPhoto: sections[0]?.type === "photo" ? 0 : -1,
  };
}
