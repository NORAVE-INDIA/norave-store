/**
 * The NORAVÉ pictures a shopper may take as their account picture (onboarding O3): square house pictures with no face,
 * served from /avatars. The same names as the store API's PictureSet; the shopper's choice is kept as "set:<name>".
 */
export const PICTURES = [
  { name: "hat", label: "Hat" },
  { name: "buckle", label: "Buckle" },
  { name: "spur", label: "Spur" },
  { name: "saddle", label: "Saddle" },
  { name: "horizon", label: "Horizon" },
  { name: "lasso", label: "Lasso" },
  { name: "boot", label: "Boot" },
  { name: "leather", label: "Leather" },
  { name: "feather", label: "Feather" },
  { name: "concho", label: "Concho" },
  { name: "cactus", label: "Cactus" },
  { name: "diamond", label: "Diamond" },
] as const;

const NAMES = new Set<string>(PICTURES.map((p) => p.name));

/** The file of a chosen NORAVÉ picture ("set:hat" is /avatars/hat.webp), or null for any other choice. */
export function pictureFile(picture: string): string | null {
  const name = picture.startsWith("set:") ? picture.slice(4) : "";
  return NAMES.has(name) ? `/avatars/${name}.webp` : null;
}

/** Whether the shopper has a picture to show (else their initial): a chosen one, or Google's when they chose none. */
export function hasPicture(me: { photo: string; profile: { picture: string } }): boolean {
  const p = me.profile.picture;
  return p === "upload" || pictureFile(p) !== null || (p === "" && me.photo !== "");
}
