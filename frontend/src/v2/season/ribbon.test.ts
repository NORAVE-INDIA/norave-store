import { describe, expect, it } from "vitest";

import { HER_WORDS, HIS_WORDS } from "@/lib/season-words";

import { ribbonWords } from "./ribbon";

describe("the ribbon's words (W4)", () => {
  it("tells each line in turn, whole when it fits", () => {
    expect(ribbonWords("Merry Christmas / Happy New Year", 15)).toEqual(["Merry Christmas", "Happy New Year"]);
  });

  it("tells a line too long for the ribbon a few words at a time, never cutting a word", () => {
    expect(ribbonWords("The first piece of the new year", 15)).toEqual(["The first piece", "of the new year"]);
    expect(ribbonWords("Extraordinarily long", 5)).toEqual(["Extraordinarily", "long"]);
  });

  it("says nothing for empty lines", () => {
    expect(ribbonWords("", 15)).toEqual([]);
    expect(ribbonWords("/  / Hello", 15)).toEqual(["Hello"]);
  });

  it("fits the house's own greetings whole on a phone", () => {
    for (const words of [...Object.values(HIS_WORDS), ...Object.values(HER_WORDS)]) {
      expect(ribbonWords(words.ribbon, 15)).toEqual(words.ribbon.split(" / "));
    }
  });
});
