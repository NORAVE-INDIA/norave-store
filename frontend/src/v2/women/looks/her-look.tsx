import type { LookDress } from "../../looks/look-pins";
import { type LookProps, LookStory } from "../../looks/look-story";

/** Her dress: every photo cut in the house curve, a pearl on each piece, her headings in italic. */
export const HER_LOOK: LookDress = {
  tall: "[clip-path:url(#her-curve-tall)]",
  wide: "[clip-path:url(#her-curve)] md:[clip-path:url(#her-curve-wide)]",
  close: "[clip-path:url(#her-curve)]",
  inner: "[clip-path:url(#her-curve)]",
  mark: "pearl",
  spot: "",
  title: "italic",
};

/** One look of her Lookbook. */
export function HerLook(props: LookProps) {
  return <LookStory {...props} dress={HER_LOOK} />;
}
