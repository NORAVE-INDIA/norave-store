import { expect, test, type Page } from "@playwright/test";

/**
 * S1 journeys (docs/USER-JOURNEYS.md): the store shell as a first time
 * visitor, a returning visitor with a saved theme, a phone user, and a
 * keyboard only user. Needs `npm run store` running.
 */

const WIDTHS = [360, 390, 768, 1024, 1280, 1536] as const;

async function siteFromApi(page: Page) {
  const res = await page.request.get("http://localhost:8100/v1/site");
  expect(res.ok()).toBeTruthy();
  return res.json() as Promise<{ brand: { name: string }; nav: { label: string; href: string }[]; home: { headline: string } }>;
}

test("home shows exactly what the API sends, nothing hardcoded", async ({ page }) => {
  const site = await siteFromApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(site.home.headline);
  await expect(page.getByRole("link", { name: `${site.brand.name}, home` }).first()).toBeVisible();
  const main = page.getByRole("navigation", { name: "Main" }).first();
  for (const item of site.nav) {
    await expect(main.getByRole("link", { name: item.label })).toHaveAttribute("href", item.href);
  }
});

test("theme follows the device when nothing is saved", async ({ browser }) => {
  for (const scheme of ["dark", "light"] as const) {
    const ctx = await browser.newContext({ colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await ctx.close();
  }
});

test("a saved theme wins over the device and is there before first paint", async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: "light" });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // Record the theme at the very first script run on the next load.
  await page.addInitScript(() => {
    new MutationObserver((_, obs) => {
      if (document.body) {
        (window as unknown as { firstTheme: string | null }).firstTheme = document.documentElement.getAttribute("data-theme");
        obs.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  const first = await page.evaluate(() => (window as unknown as { firstTheme: string | null }).firstTheme);
  expect(first).toBe("dark");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(10, 10, 10)");

  await page.getByRole("contentinfo").getByRole("radio", { name: "Device" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await ctx.close();
});

test("phone menu opens, works by keyboard and closes with Escape", async ({ page }) => {
  const site = await siteFromApi(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  const open = page.getByRole("button", { name: "Open menu" });
  await expect(open).toBeVisible();
  const box = await open.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);

  await open.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (const item of site.nav) await expect(dialog.getByRole("link", { name: item.label })).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "e2e/.screens/store-menu-360.png" });
  for (const r of await dialog.getByRole("radio").all()) {
    const b = await r.boundingBox();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(360);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await dialog.getByRole("link", { name: site.nav[0].label }).click();
  await expect(page).toHaveURL(new RegExp(`${site.nav[0].href}$`));
  await expect(page.getByRole("heading", { name: "This page is not here." })).toBeVisible();
});

test("keyboard user can skip to content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
});

test("unknown page shows the 404 inside the shell", async ({ page }) => {
  const res = await page.goto("/nothing-here");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page is not here." })).toBeVisible();
  await page.getByRole("link", { name: "Back to the home page" }).click();
  await expect(page).toHaveURL(/\/$/);
});

for (const theme of ["light", "dark"] as const) {
  for (const width of WIDTHS) {
    test(`no sideways scroll and screenshot at ${width}px ${theme}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
      const page = await ctx.newPage();
      await page.goto("/");
      await page.waitForTimeout(900); // let the opening fade finish
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `e2e/.screens/store-home-${width}-${theme}.png`, fullPage: true });
      await ctx.close();
    });
  }
}
