/**
 * The store's one solid action button: full width, ink on paper, small spaced capitals. Notify me and Add to bag
 * both use it, so the two actions a piece can have always look the same.
 */
export const SOLID_BUTTON =
  "tracking-label inline-flex h-12 w-full items-center justify-center bg-foreground px-6 text-[0.7rem] uppercase text-background transition-[opacity,scale] duration-(--duration-base) hover:opacity-90 active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The outlined partner of the solid button, for the second action beside it (Copy link, Sign out). */
export const OUTLINE_BUTTON =
  "tracking-label inline-flex min-h-12 w-full items-center justify-center gap-2 border border-foreground px-6 text-[0.7rem] uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** A quiet underlined text button, for small actions in a line (Sign out of one device, Cancel). */
export const TEXT_BUTTON =
  "inline-flex min-h-11 items-center text-sm text-muted-foreground underline decoration-current/40 underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** A text field and its spaced label, the same in every store form. */
export const FIELD =
  "h-12 w-full border border-border-strong bg-transparent px-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive";
export const FIELD_LABEL = "tracking-label text-[0.7rem] uppercase text-muted-foreground";
