import type { AppWords } from "@/lib/app-words";
import type { System, Way } from "@/lib/home-screen";

/** The button drawn beside a step (app-art.tsx). */
export type Art = "menu" | "dots" | "share" | "view-more" | "add-row" | "web-app" | "confirm" | "browser-menu" | "install";

type Word = keyof AppWords;

export type Steps = {
  /** All of it in one line, to remember: the phone covers this page once Share is open. */
  recall: Word | null;
  steps: ReadonlyArray<{ word: Word; art?: Art }>;
  tips: ReadonlyArray<Word>;
  /** The corner of the screen the first button sits in, where the arrow points. */
  corner: "bottom-left" | "bottom-right" | "bottom" | "top-right" | null;
  /** Shows Copy link, for a browser that cannot add. */
  copy: boolean;
};

const END = [
  { word: "web_app", art: "web-app" },
  { word: "confirm", art: "confirm" },
] as const;
const LIST = [{ word: "more", art: "view-more" }, { word: "add_row", art: "add-row" }, ...END] as const;
const SHARE = { word: "share", art: "share" } as const;

const one = (word: Word, art?: Art): Steps => ({ recall: null, steps: [{ word, art }], tips: [], corner: null, copy: false });

/** The steps for each way of adding, in the order the device shows them (HOME-SCREEN-APP-PLAN.md, the device table). */
export function stepsFor(way: Way, system: System): Steps {
  switch (way) {
    case "iphone-27":
      return { recall: "recall_menu", steps: [{ word: "menu_27", art: "menu" }, SHARE, ...LIST], tips: ["menu_tip", "help_missing"], corner: "bottom-left", copy: false };
    case "iphone-26":
      return { recall: "recall_menu", steps: [{ word: "menu_26", art: "dots" }, SHARE, ...LIST], tips: ["menu_tip", "help_missing"], corner: "bottom-right", copy: false };
    case "iphone-18":
      // Neither View More nor Open as Web App is there yet.
      return { recall: "recall_share", steps: [SHARE, { word: "add_row", art: "add-row" }, { word: "confirm", art: "confirm" }], tips: ["help_missing"], corner: "bottom", copy: false };
    case "ipad":
      return { recall: "recall_share", steps: [SHARE, ...LIST], tips: ["help_missing"], corner: "top-right", copy: false };
    case "ios-browser":
      return { recall: "recall_share", steps: [{ word: "other_browser", art: "share" }, ...LIST], tips: ["help_safari"], corner: null, copy: false };
    case "ios-other":
      return { ...one("open_safari"), copy: true };
    case "in-app":
      return { ...one("in_app", "browser-menu"), tips: system === "android" ? [] : ["open_safari"], copy: true };
    case "samsung":
      return one("samsung", "browser-menu");
    case "android":
      return one("android", "browser-menu");
    case "mac":
      return one("mac");
    // The browser's own offer has no steps; if it does not open, this is the same button by hand.
    case "offer":
    case "computer":
      return system === "android" ? one("android", "browser-menu") : one("computer", "install");
    case "app":
    case "none":
      return { recall: null, steps: [], tips: [], corner: null, copy: false };
  }
}
