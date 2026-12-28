import { act, render, screen, waitFor } from "@testing-library/react";
import { Activity, memo } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { useSide } from "../side/side-store";
import { useResolvedTheme } from "./theme-store";
import { useThemeTokens } from "./use-theme-tokens";

const TOKENS = ["--hat-felt"] as const;
// Like the hat on a page that nothing else redraws when it wakes.
const Cap = memo(function Cap() {
  return <p>{`${useSide()} ${useResolvedTheme()} ${useThemeTokens(TOKENS)["--hat-felt"]}`}</p>;
});
const page = (awake: boolean) => (
  <Activity mode={awake ? "visible" : "hidden"}>
    <Cap />
  </Activity>
);
const dress = (side: string, theme: string, felt: string) => {
  const root = document.documentElement;
  root.setAttribute("data-side", side);
  root.setAttribute("data-theme", theme);
  root.style.setProperty("--hat-felt", felt);
};

afterEach(() => {
  for (const name of ["data-side", "data-theme", "style"]) document.documentElement.removeAttribute(name);
});

describe("a page the shopper left and came back to", () => {
  // The router keeps a page that was left asleep, with its listeners off. On 28 Dec 2026 her cap came back in his colours.
  it("shows the side, theme and colours of now, not of when it was left", async () => {
    dress("women", "dark", "pink");
    const { rerender } = render(page(true));
    expect(screen.getByText("women dark pink")).toBeInTheDocument();
    await act(async () => dress("men", "dark", "tan")); // the switch turns before the next page arrives
    expect(screen.getByText("men dark tan")).toBeInTheDocument();
    rerender(page(false));
    await act(async () => dress("women", "light", "blush"));
    rerender(page(true));
    await waitFor(() => expect(screen.getByText("women light blush")).toBeVisible());
  });
});
