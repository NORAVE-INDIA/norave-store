import { ShareRoute } from "@/features/share/share-body";
import { V2_COLLECTION } from "@/v2/collections/dress";
import { HisLookbook } from "@/v2/looks/his-lookbook";

export { metadata } from "@/app/(site)/s/[key]/page";

/** A share link in the new store (19i): the gate and notes wear its v2 classes, the shared grid its dress, and a shared lookbook is the men's own Lookbook. */
export default function SharePageRoute(props: PageProps<"/v2/s/[key]">) {
  return <ShareRoute {...props} collection={V2_COLLECTION} lookbook={HisLookbook} />;
}
