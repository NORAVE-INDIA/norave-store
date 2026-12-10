import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
let trainingOff = false;
let down = false;
vi.mock("@/lib/api/site", () => ({ loadSite: async () => (down ? { state: "unavailable" } : { state: "ready", site: { seo: { ai_training_off: trainingOff } } }) }));

import robots, { TRAINING_CRAWLERS } from "./robots";

afterEach(() => {
  vi.unstubAllEnvs();
  trainingOff = false;
  down = false;
});

type Rule = { userAgent?: string | string[]; allow?: string | string[]; disallow?: string | string[] };
const rulesOf = async (): Promise<Rule[]> => {
  const r = await robots();
  return Array.isArray(r.rules) ? r.rules : [r.rules];
};

/** Which group a crawler follows, the way robots.txt readers pick it: its own named group, else the * group. */
function groupFor(rules: Rule[], bot: string): Rule {
  const named = rules.find((g) => [g.userAgent].flat().some((a) => a?.toLowerCase() === bot.toLowerCase()));
  return named ?? (rules.find((g) => [g.userAgent].flat().includes("*")) as Rule);
}
const closed = (g: Rule, path: string) => [g.disallow].flat().some((d) => d && (d === "/" || path.startsWith(d)));

const SEARCH = ["Googlebot", "Bingbot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User", "Claude-SearchBot", "Claude-User", "Applebot"];

describe("robots", () => {
  it("closes everything outside production", async () => {
    vi.stubEnv("APP_ENV", "staging");
    const [rule] = await rulesOf();
    expect(rule.disallow).toBe("/");
  });

  it("lets every search and answer crawler read the shop and keeps them out of private pages, with the switch on or off", async () => {
    vi.stubEnv("APP_ENV", "production");
    for (const off of [false, true]) {
      trainingOff = off;
      const rules = await rulesOf();
      for (const bot of SEARCH) {
        const g = groupFor(rules, bot);
        expect(closed(g, "/products/ranch-hat"), `${bot} product`).toBe(false);
        expect(closed(g, "/pages/refunds"), `${bot} page`).toBe(false);
        for (const p of ["/checkout", "/account/orders", "/orders/NRV-1001", "/track/NRV-1001", "/search", "/v2/search", "/preview", "/sign-in", "/auth/google"]) {
          expect(closed(g, p), `${bot} ${p}`).toBe(true);
        }
      }
    }
  });

  it("lets training crawlers in by default and closes the whole store to them when switched off", async () => {
    vi.stubEnv("APP_ENV", "production");
    let rules = await rulesOf();
    for (const bot of TRAINING_CRAWLERS) {
      expect(closed(groupFor(rules, bot), "/products/ranch-hat"), bot).toBe(false);
      expect(closed(groupFor(rules, bot), "/checkout"), bot).toBe(true);
    }
    trainingOff = true;
    rules = await rulesOf();
    for (const bot of TRAINING_CRAWLERS) expect(closed(groupFor(rules, bot), "/products/ranch-hat"), bot).toBe(true);
  });

  it("keeps training crawlers out while the settings cannot be read, and search crawlers in", async () => {
    vi.stubEnv("APP_ENV", "production");
    down = true;
    const rules = await rulesOf();
    expect(closed(groupFor(rules, "GPTBot"), "/products/ranch-hat")).toBe(true);
    expect(closed(groupFor(rules, "Googlebot"), "/products/ranch-hat")).toBe(false);
  });
});
