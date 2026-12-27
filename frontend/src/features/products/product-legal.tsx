import type { LegalFacts } from "@/lib/api/products";

const MAKER: Record<string, string> = { manufacturer: "Manufactured by", packer: "Packed by", importer: "Imported by" };
const UNITS: Record<string, [string, string]> = { unit: ["unit", "units"], pair: ["pair", "pairs"], set: ["set", "sets"] };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EMAIL = /^[^\s@?#]+@[^\s@?#]+\.[^\s@?#]+$/;

export type LegalLine = { text: string; href?: string };
export type LegalRow = { term: string; lines: LegalLine[] };

/** "2026-10" as "October 2026". Anything else is shown as it came. */
export function monthYear(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  const month = m ? Number(m[2]) : 0;
  return m && month >= 1 && month <= 12 ? `${MONTHS[month - 1]} ${m[1]}` : value;
}

/** The legal facts as rows, in the order the Legal Metrology rules name them, leaving out what is not set. */
export function legalRows(legal: LegalFacts): LegalRow[] {
  const rows: LegalRow[] = [];
  const maker = [legal.maker_name, legal.maker_address].filter((v): v is string => !!v);
  if (maker.length) rows.push({ term: MAKER[legal.maker_kind ?? ""] ?? "Made by", lines: maker.map((text) => ({ text })) });
  if (legal.country_of_origin) rows.push({ term: "Country of origin", lines: [{ text: legal.country_of_origin }] });
  if (legal.net_quantity_count) {
    const [one, many] = UNITS[legal.net_quantity_unit ?? ""] ?? ["unit", "units"];
    rows.push({ term: "Net quantity", lines: [{ text: `${legal.net_quantity_count} ${legal.net_quantity_count === 1 ? one : many}` }] });
  }
  if (legal.made_on) {
    const term = legal.made_kind === "import" ? "Month and year of import" : "Month and year of manufacture";
    rows.push({ term, lines: [{ text: monthYear(legal.made_on) }] });
  }
  const care: LegalLine[] = [];
  if (legal.care_name) care.push({ text: legal.care_name });
  if (legal.care_phone) care.push({ text: legal.care_phone, href: `tel:${legal.care_phone.replace(/[^\d+]/g, "")}` });
  if (legal.care_email) care.push(EMAIL.test(legal.care_email) ? { text: legal.care_email, href: `mailto:${legal.care_email}` } : { text: legal.care_email });
  if (care.length) rows.push({ term: "Consumer care", lines: care });
  return rows;
}

/** The details written in Mission Control (material, care, sizes) first, then the legal facts. */
export function detailRows(legal: LegalFacts | null, details: { label: string; value: string }[] = []): LegalRow[] {
  return [...details.map((d) => ({ term: d.label, lines: [{ text: d.value }] })), ...(legal ? legalRows(legal) : [])];
}

/** The rows as terms and values, a phone or an email as a link. */
export function DetailList({ rows }: { rows: LegalRow[] }) {
  return (
    <dl className="flex flex-col gap-4 text-sm">
      {rows.map((row) => (
        <div key={row.term} className="grid gap-1 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
          <dt className="text-muted-foreground">{row.term}</dt>
          <dd className="flex flex-col gap-0.5 text-foreground">
            {row.lines.map((line, i) =>
              line.href ? (
                <a key={i} href={line.href} className="inline-flex min-h-11 items-center self-start break-all underline-offset-4 hover:underline lg:min-h-0">
                  {line.text}
                </a>
              ) : (
                <span key={i} className="whitespace-pre-line">
                  {line.text}
                </span>
              ),
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The product's details, quiet and complete, below its description: the facts written in Mission Control (material,
 * care, sizes) first, then the legal facts. Nothing shows when none are set.
 */
export function ProductLegal({ legal, details = [] }: { legal: LegalFacts | null; details?: { label: string; value: string }[] }) {
  const rows = detailRows(legal, details);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="details-heading" className="flex max-w-prose flex-col gap-5 border-t border-border pt-8">
      <h2 id="details-heading" className="tracking-label text-[0.7rem] uppercase text-foreground">
        Product details
      </h2>
      <DetailList rows={rows} />
    </section>
  );
}
