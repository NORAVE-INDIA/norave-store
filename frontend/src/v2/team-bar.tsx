import { loadSite } from "@/lib/api/site";

/**
 * A thin line above the new store while Mission Control shows it to team devices only (Phase 19a), so a partner
 * always knows which store they are looking at. Gone once the switch shows the new store to everyone.
 */
export async function TeamBar() {
  const result = await loadSite();
  if (result.state !== "ready" || result.site.design !== "team") return null;
  return (
    <p className="tracking-label border-b border-border bg-surface px-4 py-2 text-center text-[0.65rem] leading-relaxed text-balance text-muted-foreground uppercase">
      Team preview of the new store. Pages not rebuilt yet look as they do today.
    </p>
  );
}
