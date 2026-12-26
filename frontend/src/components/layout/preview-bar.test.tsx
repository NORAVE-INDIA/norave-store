import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { editorLinks, PreviewBar } from "./preview-bar";

describe("PreviewBar", () => {
  it("says exactly that the draft is not public", () => {
    render(<PreviewBar back="https://mc.example.com/pages/p_1" />);
    expect(screen.getByText("Preview. Only you see this page.")).toBeTruthy();
  });

  it("links Publish to the back address with publish=1, and Back to editor to the plain address", () => {
    render(<PreviewBar back="https://mc.example.com/pages/p_1" />);
    expect(screen.getByRole("link", { name: "Publish" }).getAttribute("href")).toBe("https://mc.example.com/pages/p_1?publish=1");
    expect(screen.getByRole("link", { name: "Back to editor" }).getAttribute("href")).toBe("https://mc.example.com/pages/p_1");
  });

  it("offers no Publish when it shows the published site", () => {
    render(<PreviewBar back="https://mc.example.com/site" published />);
    expect(screen.queryByRole("link", { name: "Publish" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to editor" })).toBeTruthy();
  });

  it("keeps an existing query and replaces an old publish flag", () => {
    expect(editorLinks("https://mc.example.com/pages?tab=a&publish=0")?.publish).toBe("https://mc.example.com/pages?tab=a&publish=1");
  });

  it.each([undefined, null, "", "http://mc.example.com/", "javascript:alert(1)", "//evil.example", "/pages", "https://a b", "https://x.example\\y", "https://user:pw@mc.example.com/", "https://"])(
    "shows no links for %j",
    (back) => {
      render(<PreviewBar back={back} />);
      expect(screen.queryByRole("link")).toBeNull();
      expect(screen.getByText("Preview. Only you see this page.")).toBeTruthy();
    },
  );

  it("has no em dash or double dash in its words", () => {
    const { container } = render(<PreviewBar back="https://mc.example.com/p" />);
    expect(container.textContent).not.toMatch(/—|--/);
  });
});
