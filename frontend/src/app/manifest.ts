import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { loadSite } from "@/lib/api/site";

/** The app's name when the store cannot be read: a phone keeps the name it was given, so it is never left empty. */
const NAME = "NORAVÉ";

/**
 * What a phone or computer reads when the store is added to its Home Screen or Dock (HOME-SCREEN-APP-PLAN.md): the
 * name under the icon, the black diamond on white, and that it opens full screen. iPhone takes its icon from
 * apple-icon.png beside this file. icon.svg is left out on purpose: it is see-through and turns white in dark mode.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  await connection();
  const result = await loadSite();
  const name = result.state === "ready" ? result.site.brand.name : NAME;
  return {
    id: "/",
    name,
    short_name: name,
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "en-IN",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/brand/app-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/app-512.png", sizes: "512x512", type: "image/png" },
      // The same picture: its diamond sits inside the circle Android may cut.
      { src: "/brand/app-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
