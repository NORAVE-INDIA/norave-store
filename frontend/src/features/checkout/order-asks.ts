import { callAccount } from "@/lib/account-server";
import { shopperSchema, sizesSchema } from "@/lib/api/account";

/**
 * What Order confirmed may still ask its shopper. profile: nothing of it is kept yet (no picture, birthday, age range,
 * gender or saved size), most often an account that checked out with its name alone (U1). offers: they have not said
 * yes to offer emails (G2). False whenever the read behind it fails, so nothing is asked by mistake.
 */
export async function orderAsks(): Promise<{ profile: boolean; offers: boolean }> {
  const [me, sizes] = await Promise.all([callAccount("GET", "/v1/account/me"), callAccount("GET", "/v1/account/sizes")]);
  const p = me.ok ? shopperSchema.safeParse(me.body) : null;
  const s = sizes.ok ? sizesSchema.safeParse(sizes.body) : null;
  if (!p?.success) return { profile: false, offers: false };
  const { picture, birth_day, birth_month, age_range, gender } = p.data.profile;
  const bare = picture === "" && birth_day === 0 && birth_month === 0 && age_range === "" && gender === "";
  return { profile: bare && s?.success === true && Object.keys(s.data.mine).length === 0, offers: !p.data.offers_emails };
}
