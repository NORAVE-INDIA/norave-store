import { asBase64 } from "@/features/orders/return-photo";

/** The side of a kept account photo: sharp in the largest circle the store draws, and small to send. */
const SIDE = 512;
/** Under the store API's limit with room to spare. */
const LIMIT = 170 * 1024;

/**
 * A photo the shopper chose for their account (onboarding O3): the middle square, drawn again 512 wide and saved as a
 * JPEG, lowering the quality until it fits. Answers the base64 the store API takes and a preview address, or null when
 * the file is not a picture the browser can open.
 */
export async function squarePhoto(file: File): Promise<{ data: string; preview: string } | null> {
  if (!file.type.startsWith("image/")) return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    const crop = Math.min(bitmap.width, bitmap.height);
    if (crop < 128) return null;
    const side = Math.min(SIDE, crop);
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, side, side);
    for (const quality of [0.86, 0.74, 0.62, 0.5]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (blob && blob.size <= LIMIT) {
        const data = await asBase64(blob);
        return { data, preview: `data:image/jpeg;base64,${data}` };
      }
    }
    return null;
  } finally {
    bitmap.close();
  }
}
