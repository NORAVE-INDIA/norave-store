import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { feedXml } from "@/lib/seo/feed";
import { productJsonLd, productTags } from "@/lib/seo/json-ld";
import { fixtureProduct, fixtureVariant } from "@/test/fixtures";
import { Price } from "@/v2/kit/price";

import { piecePrice } from "./price";

const opts = { siteUrl: "https://norave.example", brand: "NORAVÉ" };

describe("a piece with no price yet", () => {
  const soon = fixtureProduct({
    sell_state: "notify",
    price_paise: 0,
    mrp_paise: null,
    variants: [fixtureVariant({ size: "UK 4", price_paise: 0, mrp_paise: null }), fixtureVariant({ id: "v2", size: "UK 5", price_paise: 0, mrp_paise: null })],
  });

  it("says Coming soon where the price would be, and a priced one its price", () => {
    expect(piecePrice(0)).toBe("Coming soon");
    expect(piecePrice(149900)).toBe("₹1,499");
    render(<Price paise={0} mrp={null} />);
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("₹");
  });

  it("tells search engines and Google Shopping nothing at ₹0", () => {
    for (const p of [soon, { ...soon, variants: soon.variants.slice(0, 1) }]) {
      expect(JSON.stringify(productJsonLd(p, opts))).not.toMatch(/offers|"price"|0\.00/i);
    }
    expect(JSON.stringify(productTags(soon))).not.toContain("price");
    expect(feedXml([soon], opts)).not.toContain("<item>");
  });
});
