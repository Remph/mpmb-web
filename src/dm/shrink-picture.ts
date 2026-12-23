// A picture from the game master's device, made into the small square the app keeps. Needs a browser's canvas, so
// e2e/dm-pictures.spec.ts tests it.
import { cropOf, MAX_PICTURE, PICTURE_SIZE, pictureFrom, type Picture } from './pictures.ts';

const QUALITY = 0.85;

const asText = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error ?? new Error('Unreadable picture')));
    reader.readAsDataURL(blob);
  });

const encoded = (canvas: HTMLCanvasElement, type: string): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));

/** The small copy, or null when the browser can't read the file as a picture. */
export async function shrinkPicture(file: Blob): Promise<Picture | null> {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return null;
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_SIZE;
  canvas.height = PICTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const { x, y, size } = cropOf(image.width, image.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, x, y, size, size, 0, 0, PICTURE_SIZE, PICTURE_SIZE);
  image.close();
  // WebP keeps the see-through edge of a round token. A browser that can't write it (Safari) answers with a large
  // PNG: then a JPEG, on white, since it has no see-through and would turn black there.
  const webp = await encoded(canvas, 'image/webp');
  if (webp?.type === 'image/webp') return pictureFrom(await asText(webp));
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = 'white';
  context.fillRect(0, 0, PICTURE_SIZE, PICTURE_SIZE);
  const jpeg = await encoded(canvas, 'image/jpeg');
  return jpeg && jpeg.size < MAX_PICTURE ? pictureFrom(await asText(jpeg)) : null;
}
