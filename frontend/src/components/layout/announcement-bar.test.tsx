import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AnnouncementBar } from "./announcement-bar";

describe("AnnouncementBar", () => {
  it("shows bold and italic, and pasted HTML as the letters typed", () => {
    const { container } = render(<AnnouncementBar announcement={{ text: "New **season** *hats* <b>now</b>" }} />);
    expect(container.querySelector("strong")?.textContent).toBe("season");
    expect(container.querySelector("em")?.textContent).toBe("hats");
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("<b>now</b>");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("links to a store page in the same tab", () => {
    render(<AnnouncementBar announcement={{ text: "Shop *hats*", href: "/products/ranch-hat" }} />);
    const link = screen.getByRole("link", { name: "Shop hats" });
    expect(link).toHaveAttribute("href", "/products/ranch-hat");
    expect(link).not.toHaveAttribute("target");
  });

  it("opens an outside address in a new tab and says so", () => {
    render(<AnnouncementBar announcement={{ text: "Also on Amazon", href: "https://www.amazon.in/norave" }} />);
    const link = screen.getByRole("link", { name: "Also on Amazon (opens in a new tab)" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
