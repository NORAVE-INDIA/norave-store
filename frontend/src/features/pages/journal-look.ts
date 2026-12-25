/** The Journal's page, title and grid, shared by the page and its loading shape so nothing moves when it arrives. */
export const JOURNAL = {
  page: "container-page py-12 md:py-20 v2:pt-6 v2:pb-28 v2:md:pt-10 v2:lg:pb-24",
  title: "font-luxe text-[clamp(2.75rem,7vw,5.5rem)] leading-[0.98] font-light text-balance text-ink v2:text-[clamp(2.25rem,6vw,4.5rem)]",
  intro: "mt-5 max-w-[34rem] text-lg leading-relaxed text-pretty text-foreground md:mt-6",
  grid: "mt-10 grid list-none grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 md:mt-14 lg:gap-x-10 xl:grid-cols-3",
  cover: "aspect-[4/5] overflow-hidden bg-surface v2:rounded-card",
} as const;
