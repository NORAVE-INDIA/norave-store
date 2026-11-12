const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Integer paise to shopper text, for example 349900 becomes "Rs 3,499". Odd paise keep two decimals. */
export function formatPrice(paise: number): string {
  const rupees = paise / 100;
  return `Rs ${paise % 100 === 0 ? inr.format(rupees) : inrExact.format(rupees)}`;
}

/** The saving between a struck price and the real price, or null when there is none. */
export function formatSaving(paise: number, mrpPaise: number | null): string | null {
  if (mrpPaise === null || mrpPaise <= paise) return null;
  return `Save ${formatPrice(mrpPaise - paise)}`;
}
