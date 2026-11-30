// Turning a picture into the small one a node is drawn with, in this browser (slice GG2h1; ADR-079 and ADR-105): the browser's half of the
// workspace's `canvas/iconImage.ts` `thumbnailFromFile`, which draws on a canvas, so the shared package cannot hold it (it binds the step
// in: `bindEntityThumbnail`). The file check and the middle square are the shared package's. The file is read as a `data:` address, never
// an object address (`blob:`), which the page's policy does not admit for an image (`img-src 'self' data:`), and is never sent anywhere.
import { MAX_IMAGE_ICON_CHARS, checkPictureFile, isSafeImageDataUrl, squareCrop } from "@ospreyflow/glass-shared";

const THUMBNAIL_SIDES = [64, 48, 32];

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("That file could not be read as a picture.")));
    reader.onerror = () => reject(new Error("That file could not be read as a picture."));
    reader.readAsDataURL(file);
  });
}

async function load(file: Blob): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = await readAsDataUrl(file);
  try {
    await image.decode();
  } catch {
    throw new Error("That file could not be read as a picture.");
  }
  return image;
}

/** The middle square of the picture, drawn at 64 units (smaller if it would still be too big to keep) as a PNG data address; rejects with
 * a sentence for the reader when the file cannot be used (an SVG among them). */
export async function thumbnailOf(file: Blob): Promise<string> {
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

/** A drawing as a raster-sized SVG address (its own width and height, so every browser loads it at a size), in `colourHex`. */
export function drawingUri(markup: string | null): string | null {
  if (markup === null) return null;
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="64" height="64">${markup}</svg>`)}`;
}
