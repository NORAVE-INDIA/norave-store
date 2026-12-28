import { cookies } from "next/headers";

import { askedSide, type Side, TEAM_SIDE_COOKIE, type WomenState } from "./side";

/** askedSide for a page of the store: while only the team has her side, for=women counts on their own devices alone. */
export async function pageAsks(v: string | string[] | undefined, state: WomenState | undefined): Promise<Side | undefined> {
  const side = askedSide(v, state);
  return side && state === "team" && !(await cookies()).has(TEAM_SIDE_COOKIE) ? undefined : side;
}
