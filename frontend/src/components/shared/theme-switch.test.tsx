import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { THEME_COOKIE } from "@/lib/theme/theme";
import { setDeviceDark } from "@/test/setup";

import { ThemeSwitch } from "./theme-switch";

function reset() {
  setDeviceDark(false);
  document.cookie = `${THEME_COOKIE}=; Path=/; Max-Age=0`;
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-theme-pref");
}

async function open() {
  const user = userEvent.setup();
  render(<ThemeSwitch />);
  await user.click(screen.getByRole("button", { name: /change theme/i }));
  return user;
}

describe("ThemeSwitch", () => {
  beforeEach(reset);

  it("shows only a button until it is pressed, then a small switch", async () => {
    render(<ThemeSwitch />);
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Theme: Device. Change theme" }));
    expect(await screen.findByRole("switch", { name: "Dark theme" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Match device" })).toHaveAttribute("aria-pressed", "true");
  });

  it("rocking the switch turns the page dark as the rocker lands, and saves it", async () => {
    const user = await open();
    const rocker = await screen.findByRole("switch", { name: "Dark theme" });
    await user.click(rocker);
    expect(rocker).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"), { timeout: 3000 });
    expect(document.documentElement.dataset.themePref).toBe("dark");
    expect(document.cookie).toContain(`${THEME_COOKIE}=dark`);
    expect(screen.getByRole("button", { name: "Match device" })).toHaveAttribute("aria-pressed", "false");
  });

  it("works from the keyboard, and a choice made just before closing still sticks", async () => {
    const user = await open();
    const rocker = await screen.findByRole("switch", { name: "Dark theme" });
    rocker.focus();
    await user.keyboard(" ");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("switch")).not.toBeInTheDocument());
    // the switch folds away at once; the choice still lands when the rocker would have
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe("dark"), { timeout: 3000 });
  });

  it("Match device rocks the switch to the device's theme first, then hands the choice back to the device", async () => {
    document.documentElement.setAttribute("data-theme-pref", "dark");
    document.documentElement.setAttribute("data-theme", "dark");
    const user = await open();
    const rocker = await screen.findByRole("switch", { name: "Dark theme" });
    await user.click(screen.getByRole("button", { name: "Match device" }));
    // the device is light: the rocker heads there at once and the page follows as it lands
    expect(rocker).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Match device" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Light")).toBeInTheDocument();
    // held back until the rocker lands
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.themePref).toBe("dark");
    // a second quick tap keeps the rock going instead of jumping the page
    await user.click(screen.getByRole("button", { name: "Match device" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await waitFor(() => expect(document.documentElement.dataset.themePref).toBe("system"), { timeout: 3000 });
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("Match device hands the choice back at once when the device already shows the same theme", async () => {
    setDeviceDark(true);
    document.documentElement.setAttribute("data-theme-pref", "dark");
    document.documentElement.setAttribute("data-theme", "dark");
    const user = await open();
    await user.click(await screen.findByRole("button", { name: "Match device" }));
    // no rock to wait for: handed back at once, and the page stays as it was
    expect(document.documentElement.dataset.themePref).toBe("system");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(screen.getByRole("button", { name: "Match device" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("switch", { name: "Dark theme" })).toHaveAttribute("aria-checked", "true");
  });

  it.each(["light", "dark", "system"])("the button shows the sun or the moon of the page, never a screen (%s)", (pref) => {
    document.documentElement.setAttribute("data-theme-pref", pref);
    render(<ThemeSwitch />);
    const button = screen.getByRole("button", { name: /change theme/i });
    expect([...button.querySelectorAll("svg")].map((s) => s.dataset.icon)).toEqual(["sun", "moon"]);
    // the page's data-theme picks which one shows (dark: variant), so it is right from the first paint
    expect(button.querySelector('[data-icon="sun"]')).toHaveClass("dark:hidden");
    expect(button.querySelector('[data-icon="moon"]')).toHaveClass("hidden", "dark:block");
    expect(button).toHaveAttribute("title", `Theme: ${{ light: "Light", dark: "Dark", system: "Device" }[pref]}`);
  });

  it("the button is at least a 44 px touch target", () => {
    render(<ThemeSwitch />);
    const button = screen.getByRole("button", { name: /change theme/i });
    expect(button.className).toMatch(/min-h-11/);
    expect(button.className).toMatch(/min-w-11/);
  });
});
