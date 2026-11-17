import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { LegalFacts } from "@/lib/api/products";

import { legalRows, monthYear, ProductLegal } from "./product-legal";

const facts = (over: Partial<LegalFacts> = {}): LegalFacts => ({
  country_of_origin: "Italy",
  maker_kind: "manufacturer",
  maker_name: "Test Leather Works",
  maker_address: "Plot 4, Leather Lane",
  net_quantity_count: 1,
  net_quantity_unit: "pair",
  made_on: "2026-10",
  made_kind: "manufacture",
  care_name: "Care desk",
  care_phone: "+1 555 0100",
  care_email: "care@example.com",
  ...over,
});

const none: Partial<LegalFacts> = {
  country_of_origin: null,
  maker_kind: null,
  maker_name: null,
  maker_address: null,
  net_quantity_count: null,
  net_quantity_unit: null,
  made_on: null,
  made_kind: null,
  care_name: null,
  care_phone: null,
  care_email: null,
};

describe("monthYear", () => {
  it("names the month and keeps anything else as it came", () => {
    expect(monthYear("2026-10")).toBe("October 2026");
    expect(monthYear("2026-01")).toBe("January 2026");
    expect(monthYear("2026-13")).toBe("2026-13");
    expect(monthYear("soon")).toBe("soon");
  });
});

describe("legalRows", () => {
  it("lists the facts in the order the rules name them", () => {
    expect(legalRows(facts()).map((r) => r.term)).toEqual(["Manufactured by", "Country of origin", "Net quantity", "Month and year of manufacture", "Consumer care"]);
  });
  it("words an import, and counts more than one", () => {
    const rows = legalRows(facts({ maker_kind: "importer", made_kind: "import", net_quantity_count: 2, net_quantity_unit: "set" }));
    expect(rows[0].term).toBe("Imported by");
    expect(rows.find((r) => r.term === "Net quantity")?.lines[0].text).toBe("2 sets");
    expect(rows.some((r) => r.term === "Month and year of import")).toBe(true);
  });
  it("links the phone and a real email, and leaves out what is not set", () => {
    const rows = legalRows(facts({ country_of_origin: null, care_name: null, care_email: "not an email" }));
    expect(rows.map((r) => r.term)).not.toContain("Country of origin");
    expect(rows.find((r) => r.term === "Consumer care")?.lines).toEqual([{ text: "+1 555 0100", href: "tel:+15550100" }, { text: "not an email" }]);
  });
});

describe("ProductLegal", () => {
  it("shows the facts under Product details", () => {
    render(<ProductLegal legal={facts()} />);
    expect(screen.getByRole("heading", { name: "Product details" })).toBeTruthy();
    expect(screen.getByText("October 2026")).toBeTruthy();
    expect(screen.getByRole("link", { name: "care@example.com" }).getAttribute("href")).toBe("mailto:care@example.com");
  });
  it("shows nothing when no fact is set", () => {
    expect(render(<ProductLegal legal={facts(none)} />).container.innerHTML).toBe("");
    expect(render(<ProductLegal legal={null} />).container.innerHTML).toBe("");
  });
});
