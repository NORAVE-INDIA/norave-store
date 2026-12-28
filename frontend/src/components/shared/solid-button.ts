/**
 * Inside the new store's frame (Phase 19c, the "v2:" classes) every one of these wears design 5's look: round pills
 * in sentence case for buttons, round fields, and its semibold spaced label. Today's store is unchanged.
 */

/** Design 5's label, for a label written with tracking-label. */
export const V2_LABEL = "v2:text-[0.66rem] v2:font-semibold v2:tracking-[0.16em]";

/** A page's title in the new store's headline face (light), as every new page sets its title (font-luxe is plain CSS, so the token directly). */
export const V2_TITLE = "v2:font-(family-name:--font-headline) v2:font-light v2:tracking-[-0.01em]";

/** The small spaced label over a part of a page (Order NRV-1001, Where it is, Delivering to), in design 5's label in the new store. */
export const PART_LABEL = `tracking-label text-xs uppercase text-muted-foreground ${V2_LABEL}`;

/**
 * A calm note set apart from the page (a cancel request, a delay, a payment that did not go through): a short ink rule
 * at its side today, a soft panel in the new store, where a thick side rule reads as a warning stripe.
 */
export const NOTE = "border-l-2 border-foreground py-1 pl-4 v2:rounded-inner v2:border-l-0 v2:bg-card v2:px-4 v2:py-3";

/** Design 5's pill, for a button written with its own classes (Try again, Back to the home page). */
export const V2_PILL = "v2:rounded-full v2:text-sm v2:font-medium v2:tracking-normal v2:normal-case v2:active:scale-[0.97]";
export const V2_OUTLINE = `${V2_PILL} v2:border-border-strong`;

/**
 * The store's one solid action button: full width, ink on paper, small spaced capitals. Notify me and Add to bag
 * both use it, so the two actions a piece can have always look the same.
 */
export const SOLID_BUTTON = `tracking-label inline-flex h-12 w-full items-center justify-center gap-2 bg-foreground px-6 text-[0.7rem] uppercase text-background transition-[opacity,scale,box-shadow] duration-(--duration-base) hover:opacity-90 active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none season-edge focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring v2:h-13 ${V2_PILL}`;

/** The outlined partner of the solid button, for the second action beside it (Copy link, Sign out). */
export const OUTLINE_BUTTON = `tracking-label inline-flex min-h-12 w-full items-center justify-center gap-2 border border-foreground px-6 text-[0.7rem] uppercase text-foreground transition-[color,background-color,scale] duration-(--duration-base) hover:bg-foreground hover:text-background active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${V2_OUTLINE}`;

/** A quiet underlined text button, for small actions in a line (Sign out of one device, Cancel). */
export const TEXT_BUTTON =
  "inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground underline decoration-current/40 underline-offset-4 transition-colors duration-(--duration-base) hover:text-foreground disabled:opacity-50 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const FIELD_LOOK =
  "w-full border border-border-strong bg-transparent px-4 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive v2:border-border v2:bg-card v2:px-5";

/** A text field and its spaced label, the same in every store form. */
export const FIELD = `h-12 ${FIELD_LOOK} v2:rounded-full`;
/** A Pixel Select trigger dressed as the field beside it on v2 (the sort bar dresses its own). */
export const V2_SELECT = "v2:rounded-full v2:border-border v2:bg-card v2:pl-5";
/** The field's partner for a few lines of writing: a pill would cut into the text, so its corners stay soft. */
export const TEXT_BOX = `h-auto py-3 ${FIELD_LOOK} v2:rounded-inner`;
/**
 * A sheet rising from the bottom (cancel, help, a test payment). In the new store it is rounded on top like the bag,
 * without side borders, and keeps the sheet's fine top rim, which parts it from the dimmed page.
 */
export const BOTTOM_SHEET = "gap-6 px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:mx-auto sm:max-w-md sm:border-x v2:rounded-t-card v2:sm:border-x-0 v2:bg-card";
/** A spaced label in ink, for an order's state (On its way · NRV-1001). */
export const STATE_LABEL = `tracking-label text-[0.7rem] uppercase text-foreground ${V2_LABEL}`;
export const FIELD_LABEL = `tracking-label text-[0.7rem] uppercase text-muted-foreground ${V2_LABEL}`;
