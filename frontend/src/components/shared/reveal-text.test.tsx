import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RevealText } from "./reveal-text";

describe("RevealText on the server", () => {
  it("sends every word visible so the headline can paint before scripts run, and only moves it", () => {
    const html = renderToStaticMarkup(<RevealText as="h1" text="Western wear made to be worn" />);
    expect(html).toContain("Western");
    expect(html).not.toMatch(/opacity:\s*0[;"]/);
  });
});
