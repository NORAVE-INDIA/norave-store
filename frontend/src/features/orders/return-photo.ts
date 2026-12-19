/** The longest side a return photo keeps: enough for the team to see a mark or a seam. */
const LONGEST = 1600;
/** The most a photo may weigh as sent, under the store API's limit with room to spare. */
export const PHOTO_LIMIT = 170 * 1024;

/**
 * A photo the shopper chose, made smaller for Return or exchange (5b1): drawn again at most 1600 wide or tall and saved
 * as a JPEG, lowering the quality (and then the size) until it fits limit (PHOTO_LIMIT unless given). Answers the base64 the store API takes
 * and a small preview address to show, or null when the file is not a picture the browser can open.
 */
export async function smallerPhoto(file: File, limit = PHOTO_LIMIT): Promise<{ data: string; preview: string } | null> {
  if (!file.type.startsWith("image/")) return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    let side = Math.min(LONGEST, Math.max(bitmap.width, bitmap.height));
    for (let tries = 0; tries < 8; tries++) {
      const scale = side / Math.max(bitmap.width, bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(64, Math.round(bitmap.width * scale));
      canvas.height = Math.max(64, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.82, 0.7, 0.58]) {
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
        if (blob && blob.size <= limit) {
          const data = await asBase64(blob);
          return { data, preview: `data:image/jpeg;base64,${data}` };
        }
      }
      side = Math.round(side * 0.75);
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export async function asBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
