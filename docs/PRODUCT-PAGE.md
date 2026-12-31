# The product page

How the photo behaves (owner, 1 Jan 2027).

- **Its colours fill the page.** The colours of the photo in view spread over the whole page behind the piece, like a music player's cover. They melt into the next photo's colours, stay with the window while the piece is on screen and end softly above the reviews. Always on, it is not part of the festive lights. Code: `frontend/src/v2/product/photo-wash.tsx` (where it lies) and `wash-colours.ts` (the colours).
- **Words stay readable.** Every colour is held to a brightness where all the page's words keep 4.5 to 1, by night and by day; `wash-colours.test.ts` checks it. To make it stronger or quieter, change the richness and the alpha, never `NIGHT` or `DAY` without the test.
- **Her side has none.** It already has its own moving pink and teal over the whole page.
- **The photo stands still.** It does not float up and down, and there is no magnifier.
