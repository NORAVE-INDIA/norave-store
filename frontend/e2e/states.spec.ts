import { expect, test } from "@playwright/test";

/**
 * Shopper sees a calm message, never a broken page, when the store is not
 * published yet or the API cannot be reached. Runs only against the
 * production build on port 3199 wired to the fake API (see docs/USER-JOURNEYS.md).
 */
test.skip(!process.env.E2E_STATES, "needs the production build with the fake API");

const shot = (name: string) => `e2e/.screens/store-${name}.png`;

for (const theme of ["light", "dark"] as const) {
  test(`status page reads well at 360px ${theme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: theme });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: shot(`${process.env.E2E_STATES}-360-${theme}`), fullPage: true });
    await ctx.close();
  });
}
