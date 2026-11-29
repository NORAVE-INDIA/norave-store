/*
  Lines use a tiny markup, one string per paper line:
    "%"              the brand mark: the store's small solid diamond, as in the wordmark lockup
    "# TEXT"         the wordmark: centred, the wordmark face with its wide tracking
    "~ text"         centred italic display face (a title)
    "@ TEXT"         centred small spaced label in grey (a section name)
    "^ text"         centred
    "left | right"   two columns, the right one flush right
    "* left | right" the same in bold (a total)
    "="              a double rule
    "-"              a dashed rule
    ""               an empty line
    anything else    left aligned, leading spaces kept as an indent
*/

export type Face = "body" | "wordmark" | "title" | "label";
export type Row =
  | { k: "text"; left: string; right: string; align: "left" | "center"; bold: boolean; face: Face; src: string }
  | { k: "mark"; src: string }
  | { k: "rule"; src: string }
  | { k: "dash"; src: string }
  | { k: "blank"; src: string };

/** One paper line of the markup above, parsed. The printer and the receipt image both read lines through this. */
export function parseLine(src: string): Row {
  const t = src.trim();
  if (t === "%") return { k: "mark", src };
  if (t === "=") return { k: "rule", src };
  if (t === "-") return { k: "dash", src };
  if (t === "") return { k: "blank", src };
  const centred = (mark: string, face: Face, bold = false): Row => ({ k: "text", left: t.slice(mark.length).trim(), right: "", align: "center", bold, face, src });
  if (t.startsWith("#")) return centred("#", "wordmark");
  if (t.startsWith("~")) return centred("~", "title");
  if (t.startsWith("@")) return centred("@", "label");
  if (t.startsWith("^")) return centred("^", "body");
  let s = src;
  let bold = false;
  if (t.startsWith("*")) {
    bold = true;
    s = src.replace(/^\s*\*\s*/, "");
  }
  const bar = s.indexOf("|");
  if (bar >= 0) return { k: "text", left: s.slice(0, bar).replace(/\s+$/, ""), right: s.slice(bar + 1).trim(), align: "left", bold, face: "body", src };
  return { k: "text", left: s.replace(/\s+$/, ""), right: "", align: "left", bold, face: "body", src };
}

