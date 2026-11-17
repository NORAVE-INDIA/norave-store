import { describe, expect, it } from "vitest";

import { stockLabel, stockToShow } from "./stock-label";

describe("stockToShow", () => {
  it("talks about stock only for a piece that is ready to ship", () => {
    expect(stockToShow("ready", "sold_out")).toBe("sold_out");
    expect(stockToShow("ready", "low")).toBe("low");
    expect(stockToShow("notify", "sold_out")).toBe("in_stock");
    expect(stockToShow("preorder", "low")).toBe("in_stock");
    expect(stockLabel(stockToShow("notify", "sold_out"))).toBeNull();
  });
});
