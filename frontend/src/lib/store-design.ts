/** The store design switch in Mission Control (Phase 19a): today's screens, the new ones for team devices, or for everyone. */
export type Design = "current" | "team" | "everyone";

/**
 * On this computer only (next dev): STORE_DESIGN in .env.local shows the new store before Mission Control's switch,
 * for the pages (proxy.ts) and the draft preview alike. Anywhere else, the design Mission Control gave.
 */
export function localDesign(design: Design): Design {
  const local = process.env.NODE_ENV === "development" ? process.env.STORE_DESIGN : undefined;
  return local === "current" || local === "team" || local === "everyone" ? local : design;
}
