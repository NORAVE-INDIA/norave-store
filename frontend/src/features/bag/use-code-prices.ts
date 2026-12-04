"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";

import { holdsCode } from "@/lib/api/code";

const pricesSchema = z.object({
  code: z.string().catch(""),
  min_order_paise: z.number().catch(0),
  prices: z.record(z.string(), z.number()).catch({}),
});
export type CodePrices = z.infer<typeof pricesSchema>;

const NONE: CodePrices = { code: "", min_order_paise: 0, prices: {} };

/** The query key the code box clears after a code is added or taken away. */
export const CODE_PRICES = ["code-prices"] as const;

/**
 * The shopper's code on one piece (Phase 7): the price with it for each size it covers. Read from the browser only
 * while it holds a code, so the product page stays the same for everyone; anything going wrong shows plain prices.
 */
export function useCodePrices(slug: string): CodePrices {
  const { data } = useQuery({
    // Whether a code is held is part of the key, so a code that arrived since (a link, another tab) is read at once.
    queryKey: [...CODE_PRICES, slug, holdsCode()],
    queryFn: async () => {
      if (!holdsCode()) return NONE;
      const res = await fetch(`/api/bag/code/piece/${encodeURIComponent(slug)}`, { credentials: "same-origin" });
      if (!res.ok) return NONE;
      const parsed = pricesSchema.safeParse(await res.json().catch(() => null));
      return parsed.success ? parsed.data : NONE;
    },
    staleTime: 60_000,
    retry: false,
  });
  return data ?? NONE;
}
