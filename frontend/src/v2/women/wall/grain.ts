/** The bottle's frosted coat: a fine grain over the colour, drawn once. It also keeps the wide gradient free of bands. */
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.1 -.2"/></filter><rect width="220" height="220" filter="url(#n)"/></svg>';

export const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(SVG)}")`;
