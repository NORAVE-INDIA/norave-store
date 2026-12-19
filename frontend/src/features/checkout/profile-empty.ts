import { callAccount } from "@/lib/account-server";
import { shopperSchema, sizesSchema } from "@/lib/api/account";

/**
 * Whether the account has nothing of its profile yet: no picture, no birthday, age range or gender, and no saved size.
 * Most often an account that checked out with its name alone (U1), so Order confirmed offers the rest. False whenever
 * either read fails, so the offer is never shown by mistake.
 */
export async function profileEmpty(): Promise<boolean> {
  const [me, sizes] = await Promise.all([callAccount("GET", "/v1/account/me"), callAccount("GET", "/v1/account/sizes")]);
  const p = me.ok ? shopperSchema.safeParse(me.body) : null;
  const s = sizes.ok ? sizesSchema.safeParse(sizes.body) : null;
  if (!p?.success || !s?.success) return false;
  const { picture, birth_day, birth_month, age_range, gender } = p.data.profile;
  return picture === "" && birth_day === 0 && birth_month === 0 && age_range === "" && gender === "" && Object.keys(s.data.mine).length === 0;
}
