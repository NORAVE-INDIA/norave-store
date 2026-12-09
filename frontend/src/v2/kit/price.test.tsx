import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Price, percentOff } from "./price";

describe("the percent off", () => {
  it.each([
    [149900, 199900, 25],
    [110000, 499900, 77],
    [199900, 199900, null],
    [199900, 149900, null],
    [199900, null, null],
    [199500, 199900, null], // under 1% is no saving worth a badge
  ])("₹%i against an MRP of %s is %s", (paise, mrp, want) => {
    expect(percentOff(paise, mrp)).toBe(want);
  });

  it("rounds down, never promising more than the saving", () => {
    expect(percentOff(66700, 100000)).toBe(33);
  });

  it("gives an exact saving in full, where floating point would lose a point", () => {
    expect(percentOff(71000, 100000)).toBe(29);
    expect(percentOff(42000, 100000)).toBe(58);
  });
});

describe("the price", () => {
  it("shows the MRP struck through and the percent off when on sale", () => {
    render(<Price paise={149900} mrp={199900} />);
    expect(screen.getByText("₹1,499")).toBeInTheDocument();
    expect(screen.getByText("₹1,999").closest("s")).not.toBeNull();
    expect(screen.getByText("25% off")).toBeInTheDocument();
  });

  it("shows only the price when there is no saving", () => {
    render(<Price paise={329900} mrp={null} />);
    expect(screen.getByText("₹3,299")).toBeInTheDocument();
    expect(screen.queryByText(/off/)).toBeNull();
  });
});
