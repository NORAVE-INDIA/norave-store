/**
 * The `sizes` of a photo as wide as the phone. A sharp phone (three dots to a point) would take the 1280 file for a
 * 390 wide screen; asked for 72.7% it takes the 960 one, over two dots to a point on every phone, about half the wait
 * on a slow line (measured 26 Dec 2026). 72.7 keeps screens from 360 to 440 wide on that one file.
 * Kept out of product-image.tsx: that file runs in the browser, and a server file reading a plain value from it gets an
 * error text instead of the value.
 */
export const FULL_WIDTH = "(min-resolution: 2.5dppx) 72.7vw, 100vw";
