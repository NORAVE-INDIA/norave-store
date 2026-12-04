/**
 * Reading a size chart for the size guide (Phase 4, step 4a). Charts are free tables written in Mission Control, so
 * the numbers are read from the cells: "7 1/4", "24.5" and ranges like "32-34". A column is a measurement when its
 * name carries a unit, like "Head (cm)" or "Waist (in)".
 */

export type Unit = "cm" | "in";

export type Chart = { columns: string[]; rows: string[][] };

/** A measurement column: where it is, what it measures and in which unit. */
export type Measure = { index: number; name: string; unit: Unit };

const UNIT = /\s*\((cm|in)\)\s*$/i;

/** The number in a cell, as a low and high bound: "7 1/4" is 7.25, "32-34" is 32 to 34. Null when it is not a number. */
export function readCell(cell: string): [number, number] | null {
  const parts = cell
    .trim()
    .split(/\s*(?:-|to|–)\s*/)
    .map(readNumber);
  if (parts.length === 0 || parts.length > 2 || parts.some((n) => n === null)) return null;
  const [lo, hi = lo] = parts as number[];
  return lo <= hi ? [lo, hi] : [hi, lo];
}

function readNumber(s: string): number | null {
  const m = /^(\d+(?:\.\d+)?)(?:\s+(\d+)\/(\d+))?$/.exec(s.trim()) ?? /^()(\d+)\/(\d+)$/.exec(s.trim());
  if (!m) return null;
  const whole = m[1] ? Number(m[1]) : 0;
  const frac = m[2] && m[3] && Number(m[3]) > 0 ? Number(m[2]) / Number(m[3]) : 0;
  return whole + frac;
}

/** The columns that measure something in cm or in, with a number in every row. The first column (the size) never counts. */
export function measures(chart: Chart): Measure[] {
  const out: Measure[] = [];
  chart.columns.forEach((name, index) => {
    const m = UNIT.exec(name);
    if (index === 0 || !m || chart.rows.length === 0) return;
    if (chart.rows.every((r) => readCell(r[index] ?? "") !== null)) out.push({ index, name: name.replace(UNIT, ""), unit: m[1].toLowerCase() as Unit });
  });
  return out;
}

/** The units a shopper can switch between: both, when some measurement is given in cm and in inches. */
export function pairedUnits(chart: Chart): Unit[] {
  const list = measures(chart);
  const both = list.some((a) => a.unit === "cm" && list.some((b) => b.unit === "in" && b.name.toLowerCase() === a.name.toLowerCase()));
  return both ? ["cm", "in"] : [];
}

/** The columns to show: with both units in the chart, only the chosen one's measurement columns. */
export function shownColumns(chart: Chart, unit: Unit | null): number[] {
  // Only a measurement also given in the chosen unit is hidden; one given in a single unit always shows.
  const list = measures(chart);
  const inChosen = new Set(list.filter((m) => m.unit === unit).map((m) => m.name.toLowerCase()));
  const hidden = new Set(unit ? list.filter((m) => m.unit !== unit && inChosen.has(m.name.toLowerCase())).map((m) => m.index) : []);
  return chart.columns.map((_, i) => i).filter((i) => !hidden.has(i));
}

/** The measurement a shopper types into: the first one in the chosen unit, else the first one there is. */
export function inputMeasure(chart: Chart, unit: Unit | null): Measure | null {
  const list = measures(chart);
  return list.find((m) => m.unit === unit) ?? list[0] ?? null;
}

export type Fit = { row: number; between: boolean; beyond: "small" | "large" | null };

/**
 * The row that fits a measurement. Inside a row's range is that row. Between two rows is the larger one (makers and
 * the charts' own notes say to size up). Below the first row is the first; above the last is the last, said so.
 */
export function findFit(chart: Chart, m: Measure, value: number): Fit | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const bounds = chart.rows.map((r) => readCell(r[m.index] ?? ""));
  if (bounds.some((b) => b === null)) return null;
  const list = bounds as [number, number][];
  const exact = list.findIndex(([lo, hi]) => value >= lo && value <= hi);
  if (exact >= 0) return { row: exact, between: false, beyond: null };
  // Rows may be written in either order: walk them from the smallest measurement up.
  const order = list.map((b, i) => [b, i] as const).sort((a, b) => a[0][0] - b[0][0]);
  const up = order.find(([[lo]]) => lo >= value);
  if (!up) return { row: order[order.length - 1][1], between: false, beyond: "large" };
  if (up === order[0]) return { row: up[1], between: false, beyond: "small" };
  return { row: up[1], between: true, beyond: null };
}

/** A typed measurement: digits with a decimal point or comma. Null when it is not a number. */
export function readTyped(s: string): number | null {
  const v = s.trim().replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(v) ? Number(v) : null;
}
