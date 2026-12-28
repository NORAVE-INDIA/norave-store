/**
 * The house curve of the women's side, two soft humps with a rounded dip between them: the crease of a hat, the
 * scalloped top of a western boot and a sweetheart neckline at once. Drawn once for the page, in three depths, and
 * every photo and plate of hers is cut with it (`[clip-path:url(#her-curve)]`). The rail draws the same line in 3D.
 */
export function Curves() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <clipPath id="her-curve" clipPathUnits="objectBoundingBox">
        <path d="M0,.15 C0,.05 .10,0 .25,0 C.38,0 .43,.07 .5,.07 C.57,.07 .62,0 .75,0 C.90,0 1,.05 1,.15 L1,.965 Q1,1 .953,1 L.047,1 Q0,1 0,.965Z" />
      </clipPath>
      {/* For a photo much taller than a card. */}
      <clipPath id="her-curve-tall" clipPathUnits="objectBoundingBox">
        <path d="M0,.13 C0,.04 .10,0 .25,0 C.38,0 .43,.046 .5,.046 C.57,.046 .62,0 .75,0 C.90,0 1,.04 1,.13 L1,.965 Q1,1 .953,1 L.047,1 Q0,1 0,.965Z" />
      </clipPath>
      {/* For a photo across the page. */}
      <clipPath id="her-curve-wide" clipPathUnits="objectBoundingBox">
        <path d="M0,.2 C0,.07 .10,0 .25,0 C.38,0 .43,.1 .5,.1 C.57,.1 .62,0 .75,0 C.90,0 1,.07 1,.2 L1,.95 Q1,1 .965,1 L.035,1 Q0,1 0,.95Z" />
      </clipPath>
    </svg>
  );
}
