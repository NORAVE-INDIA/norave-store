import { getLooks } from "@/lib/api/looks";
import { HERS } from "@/lib/side/side";

import { LookbookPage } from "../../looks/lookbook-page";
import { HER_TITLE } from "../kit";
import { HerLook } from "./her-look";

/** The page of every women's look. */
export async function HerLookbook({ title }: { title: string }) {
  return <LookbookPage title={title} note="Press a pearl to see the piece." looks={await getLooks("women")} Look={HerLook} titleClass={HER_TITLE} shop={HERS.shop} />;
}
