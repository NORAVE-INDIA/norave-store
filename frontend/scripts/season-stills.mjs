// The still pictures of the season's window, taken from the 3D itself (src/v2/season/window-scene.ts), so the 3D takes
// over from them without a jump. Run it again after any change to the scene, from frontend/:
//   node scripts/season-stills.mjs
import { readFile, stat } from "node:fs/promises";

import { chromium } from "playwright";
import { rolldown } from "rolldown";
import sharp from "sharp";

const OUT = "public/brand/season";
// Each is drawn a little wider than any screen shows, because the page centres it and cuts the sides.
const SIZES = [
  { name: "computer", phone: false, w: 2700, h: 900, scale: 1 },
  { name: "phone", phone: true, w: 960, h: 700, scale: 2 },
];
const PAGE = "http://stills.test/";

const bundle = await rolldown({ input: "src/v2/season/window-scene.ts", resolve: { alias: { "@": `${process.cwd()}/src` } } });
const { output } = await bundle.generate({ format: "iife", name: "season", minify: true });

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu"] });
for (const { name, phone, w, h, scale } of SIZES) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  await page.route("**/*", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<body style='margin:0;background:transparent'></body>" });
    return route.fulfill({ body: await readFile(`public${pathname}`), contentType: "image/jpeg" });
  });
  await page.goto(PAGE);
  await page.addScriptTag({ content: output[0].code });
  for (const look of ["christmas", "new_year"]) {
    // By day there are no street lights, so Quiet has nothing to leave out.
    for (const [theme, quiet, hat] of [["dark", false], ["dark", true], ["light", false]].flatMap((o) => [[...o, true], [...o, false]])) {
      await page.evaluate(
        async (o) => {
          document.body.innerHTML = `<div style="position:relative;width:${innerWidth}px;height:${innerHeight}px"></div>`;
          document.body.firstElementChild.style.overflow = "hidden";
          await globalThis.season.createWindow(document.body.firstElementChild, o);
          const canvas = document.querySelector("canvas");
          canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
        },
        { look, theme, quiet, phone, hat, still: true },
      );
      const file = `${OUT}/${look.replace("_", "-")}-${theme}${quiet ? "-quiet" : ""}${hat ? "" : "-ledge"}-${name}.webp`;
      const shot = await page.screenshot({ omitBackground: true });
      await sharp(shot).webp({ quality: 82, alphaQuality: 80, effort: 6 }).toFile(file);
      console.log(file, Math.round((await stat(file)).size / 1024));
    }
  }
  await context.close();
}
await browser.close();
