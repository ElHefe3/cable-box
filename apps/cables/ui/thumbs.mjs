// Small copies of photos for lists. The original is shown first; this makes the copy in the background.
export async function makeThumb(blob, max = 320, quality = 0.8) {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    return await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
  } catch { return null; } // A photo that cannot be decoded just keeps showing the original.
}
