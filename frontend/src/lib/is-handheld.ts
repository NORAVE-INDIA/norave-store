/** Phones and tablets: a touch screen or a narrow one. These have the least to spare. */
export const isHandheld = () => window.matchMedia("(pointer: coarse), (max-width: 767px)").matches;
