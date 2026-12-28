const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Integer paise to shopper text, for example 349900 becomes "₹3,499". Odd paise keep two decimals. */
export function formatPrice(paise: number): string {
  const rupees = paise / 100;
  return `₹${paise % 100 === 0 ? inr.format(rupees) : inrExact.format(rupees)}`;
}

/** A piece's price on the store: "Coming soon" while Mission Control has set none, which only a Notify me piece may have. */
export function piecePrice(paise: number): string {
  return paise > 0 ? formatPrice(paise) : "Coming soon";
}

/** The saving between a struck price and the real price, or null when there is none. */
export function formatSaving(paise: number, mrpPaise: number | null): string | null {
  if (mrpPaise === null || mrpPaise <= paise) return null;
  return `Save ${formatPrice(mrpPaise - paise)}`;
}

/** A redeem code's saving as a total line shows it, for example "−₹300" (a true minus sign, never a dash). */
export function formatMinus(paise: number): string {
  return `−${formatPrice(paise)}`;
}
