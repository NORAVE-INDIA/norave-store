import { describe, expect, it } from "vitest";

import { giftNoteSize } from "@/features/checkout/gift-choice";

import { cleanWords } from "./clean-words";

// The same cases as TestGiftNote in the store API, so both sides keep and count a note alike.
describe("cleanWords", () => {
  it.each([
    ["french", "Joyeux anniversaire, Élodie ! Ça te va à ravir.", "Joyeux anniversaire, Élodie ! Ça te va à ravir."],
    ["japanese", "お誕生日おめでとう。\nいつまでも元気でね。", "お誕生日おめでとう。\nいつまでも元気でね。"],
    ["punjabi", "ਜਨਮਦਿਨ ਮੁਬਾਰਕ ਵੀਰ ਜੀ 🎂", "ਜਨਮਦਿਨ ਮੁਬਾਰਕ ਵੀਰ ਜੀ 🎂"],
    ["arabic", "عيد ميلاد سعيد", "عيد ميلاد سعيد"],
    ["emoji, flag and skin tone", "🤠🇮🇳👍🏽❤️", "🤠🇮🇳👍🏽❤️"],
    ["joined emoji stay joined", "From all of us 👨\u200d👩\u200d👧", "From all of us 👨\u200d👩\u200d👧"],
    ["a joiner inside a word stays", "क्\u200dष", "क्\u200dष"],
    ["joiners alone are no note", " \u200d\u200c ", ""],
    ["hidden direction and invisible signs go", "Love\u202e\u2066 you\u200b\u2060\ufeff", "Love you"],
    ["an accent typed as a second sign joins its letter", "Rene\u0301e, c\u0327a", "Renée, ça"],
    ["tidied", "  For you,\u0000 Riya.\u200b \r\n\r\n\r\nLove, A. ", "For you, Riya.\n\nLove, A."],
  ])("%s", (_, input, want) => {
    expect(cleanWords(input)).toBe(want);
  });

  it("counts letters as the store does, one per sign the store counts", () => {
    expect(giftNoteSize("ਜਨਮਦਿਨ 🎂")).toEqual({ letters: 8, lines: 1 });
    expect(giftNoteSize("👨\u200d👩\u200d👧")).toEqual({ letters: 5, lines: 1 });
  });
});
