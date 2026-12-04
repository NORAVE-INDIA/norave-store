/**
 * The measuring figures of the size guide (Phase 4, step 4a1): a quiet line drawing per kind of chart, and where each
 * measurement is taken on it. The drawings are part of the guide's look; the names shown beside the dots are the
 * chart's own column names from Mission Control, and a dot shows only when the chart has that measurement.
 * Drawn on a 240 by 280 grid; the view leaves room either side for the names.
 */

export type FigurePoint = {
  key: string;
  /** Which column names this measurement answers to (the unit removed, any case). */
  test: RegExp;
  x: number;
  y: number;
  /** The dashed line of what is measured. */
  guide: string;
};

export type Figure = { outline: string; details: string; points: FigurePoint[] };

const COLLAR = "M100 40 L112 62 L120 47 L128 62 L140 40";
const shoulder: FigurePoint = { key: "shoulder", test: /shoulder/i, x: 156, y: 45, guide: "M68 50 L172 50" };

const FULL_SLEEVE: Figure = {
  outline: "M100 40 Q120 54 140 40 L172 50 L212 200 L194 206 L166 104 L166 250 L74 250 L74 104 L46 206 L28 200 L68 50 Z",
  details: `${COLLAR} M120 47 V250`,
  points: [
    shoulder,
    { key: "chest", test: /chest|bust/i, x: 100, y: 116, guide: "M74 116 H166" },
    { key: "waist", test: /waist/i, x: 140, y: 186, guide: "M74 186 H166" },
    { key: "sleeve", test: /sleeve|arm/i, x: 198, y: 124, guide: "M178 50 L218 198" },
    { key: "length", test: /length/i, x: 92, y: 220, guide: "M92 48 V250" },
  ],
};

const HALF_SLEEVE: Figure = {
  outline: "M100 40 Q120 54 140 40 L172 50 L200 104 L184 116 L166 98 L166 250 L74 250 L74 98 L56 116 L40 104 L68 50 Z",
  details: `${COLLAR} M120 47 V250`,
  points: [
    shoulder,
    { key: "chest", test: /chest|bust/i, x: 100, y: 122, guide: "M74 122 H166" },
    { key: "waist", test: /waist/i, x: 140, y: 190, guide: "M74 190 H166" },
    { key: "sleeve", test: /sleeve|arm/i, x: 190, y: 75, guide: "M178 47 L206 101" },
    { key: "length", test: /length/i, x: 92, y: 222, guide: "M92 48 V250" },
  ],
};

const VEST: Figure = {
  outline: "M96 40 L120 118 L144 40 L164 46 Q160 92 172 106 L172 236 L120 256 L68 236 L68 106 Q80 92 76 46 Z",
  details: "M120 118 V253",
  points: [
    { key: "chest", test: /chest|bust/i, x: 98, y: 140, guide: "M70 140 H170" },
    { key: "waist", test: /waist/i, x: 142, y: 196, guide: "M70 196 H170" },
    { key: "length", test: /length/i, x: 154, y: 160, guide: "M154 44 V246" },
  ],
};

const LOWERS: Figure = {
  outline: "M68 30 H172 L180 262 H132 L120 112 L108 262 H60 Z",
  details: "M68 44 H172 M120 44 V100",
  points: [
    { key: "waist", test: /waist/i, x: 96, y: 37, guide: "M68 37 H172" },
    { key: "hip", test: /hip|seat/i, x: 146, y: 84, guide: "M64 84 H176" },
    { key: "inseam", test: /inseam|inside leg|inner leg/i, x: 114, y: 190, guide: "M120 116 L110 258" },
    { key: "length", test: /length|outseam/i, x: 188, y: 150, guide: "M184 30 L192 262" },
  ],
};

const head = (y: number, rx: number): FigurePoint => ({
  key: "head",
  test: /head|circumference/i,
  x: 120 + rx,
  y,
  guide: `M${120 - rx} ${y} A${rx} 7 0 1 0 ${120 + rx} ${y} A${rx} 7 0 1 0 ${120 - rx} ${y}`,
});

const HAT: Figure = {
  outline: "M88 120 Q85 84 92 66 Q98 52 110 58 L120 66 L130 58 Q142 52 148 66 Q155 84 152 120 M24 122 Q52 112 88 118 L152 118 Q188 112 216 122 Q200 140 120 144 Q40 140 24 122 Z",
  details: "M89 106 Q120 111 151 106 M120 66 V90",
  points: [head(116, 34)],
};

const CAP: Figure = {
  outline: "M76 132 Q72 72 120 68 Q168 72 164 132 Z M164 132 Q196 134 212 148 Q180 152 150 140",
  details: "M120 68 V132 M98 74 Q92 100 96 132 M142 74 Q148 100 144 132",
  points: [head(126, 44)],
};

const BOOT: Figure = {
  outline: "M118 28 Q152 28 157 72 Q162 114 152 150 Q144 188 147 220 Q150 254 121 256 Q92 254 94 214 Q96 176 90 140 Q82 96 88 62 Q94 30 118 28 Z",
  details: "",
  points: [
    { key: "foot", test: /foot|length/i, x: 176, y: 140, guide: "M176 28 V254" },
    { key: "width", test: /width|ball/i, x: 100, y: 92, guide: "M88 92 H158" },
  ],
};

const hole = (x: number) => `M${x - 2} 130 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0`;

const BELT: Figure = {
  outline: "M24 106 H60 V154 H24 Z M60 116 H226 L236 130 L226 144 H60",
  details: `M32 114 H52 V146 H32 Z M42 130 H70 ${[176, 188, 200, 212].map(hole).join(" ")}`,
  points: [{ key: "waist", test: /waist|belt|length/i, x: 124, y: 164, guide: "M60 164 H188 M60 158 V170 M188 158 V170" }],
};

export const FIGURES: Record<string, Figure> = {
  full_sleeve: FULL_SLEEVE,
  half_sleeve: HALF_SLEEVE,
  vests: VEST,
  lowers: LOWERS,
  hats: HAT,
  caps: CAP,
  boots: BOOT,
  belts: BELT,
};

export type ShownPoint = FigurePoint & { label: string; columns: number[]; n: number };

const UNIT = /\s*\((cm|in)\)\s*$/i;

/**
 * The dots to draw for a chart: each measurement of the figure that some column names (the first column, the size,
 * never counts). A column belongs to the first measurement that answers to it, so "Sleeve length" is the sleeve,
 * never the length. The name shown is the column's own, without its unit.
 */
export function figurePoints(kind: string, columns: readonly string[]): ShownPoint[] {
  const figure = FIGURES[kind];
  if (!figure) return [];
  const taken = new Set<number>();
  const out: ShownPoint[] = [];
  for (const p of figure.points) {
    const cols = columns.map((c, i) => [c.replace(UNIT, ""), i] as const).filter(([name, i]) => i > 0 && !taken.has(i) && p.test.test(name));
    if (cols.length === 0) continue;
    cols.forEach(([, i]) => taken.add(i));
    out.push({ ...p, label: cols[0][0], columns: cols.map(([, i]) => i), n: out.length + 1 });
  }
  return out;
}
