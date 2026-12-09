import { ShareRoute } from "@/features/share/share-body";
import { V2_COLLECTION } from "@/v2/collections/dress";
import { V2_LOOKBOOK } from "@/v2/sections/lookbook-section";

export { metadata } from "@/app/(site)/s/[key]/page";

/** A share link in the new store (19i): the gate and notes wear its v2 classes, the shared runway and grid its dress. */
export default function SharePageRoute(props: PageProps<"/v2/s/[key]">) {
  return <ShareRoute {...props} collection={V2_COLLECTION} lookbook={V2_LOOKBOOK} />;
}
