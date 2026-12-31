import type { LookDress } from "./look-pins";
import { type LookProps, LookStory } from "./look-story";

/** His dress: rounded photos like the rest of the store, a silver concho on each piece, upright headings. */
export const HIS_LOOK: LookDress = { tall: "rounded-card", wide: "rounded-card", close: "rounded-card", inner: "rounded-inner", mark: "concho", spot: "concho-light", title: "" };

/** One look of his Lookbook. The season's pearls and bows are hers, so his is never dressed in them. */
export function HisLook(props: LookProps) {
  return <LookStory {...props} festive={false} dress={HIS_LOOK} />;
}
