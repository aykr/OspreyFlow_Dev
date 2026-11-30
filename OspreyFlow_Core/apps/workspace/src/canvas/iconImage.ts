// Turning a file the analyst chose into the small picture kept for a type (ADR-079). The file is read
// and cut in this browser and never sent anywhere.
import { MAX_IMAGE_ICON_CHARS, MAX_PICTURE_BYTES, PICTURE_ACCEPT, checkPictureFile, isSafeImageDataUrl, squareCrop } from "@ospreyflow/glass-shared";

// The file check and the middle square are the shared package's (`canvas/iconChoice.ts`, slice GG2h1, moved from here: I11).
export { MAX_PICTURE_BYTES, PICTURE_ACCEPT, checkPictureFile, squareCrop };
const THUMBNAIL_SIDES = [64, 48, 32];

function load(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be read as a picture."));
    };
    image.src = url;
  });
}

/** The middle square of the file, drawn at 64 units (smaller if it would still be too big to keep) as
 * a PNG data address. Rejects with a sentence for the analyst when the file cannot be used. Any
 * `Blob` will do — a `File` is one — since only its type, size and bytes are read. */
export async function thumbnailFromFile(file: Blob): Promise<string> {
  const refusal = checkPictureFile(file);
  if (refusal !== null) throw new Error(refusal);
  const image = await load(file);
  const { sx, sy, side } = squareCrop(image.naturalWidth, image.naturalHeight);
  for (const size of THUMBNAIL_SIDES) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("This browser cannot make a thumbnail.");
    context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
    const url = canvas.toDataURL("image/png");
    if (isSafeImageDataUrl(url) && url.length <= MAX_IMAGE_ICON_CHARS) return url;
  }
  throw new Error("That picture is too detailed to keep small; try a simpler one.");
}
