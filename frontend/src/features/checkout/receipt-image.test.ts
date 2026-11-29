import { describe, expect, it } from "vitest";

import { jpegPdf } from "./receipt-image";

describe("jpegPdf", () => {
  it("writes a PDF whose table points at each object and at the table itself", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const text = new TextDecoder("latin1").decode(await jpegPdf(jpeg, 30, 60, 540, 1080).arrayBuffer());
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 540.00 1080.00]");
    expect(text).toContain("/Width 30 /Height 60");
    const startxref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    const offsets = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((o, i) => expect(text.slice(o, o + 8)).toBe(`${i + 1} 0 obj\n`));
  });
});
