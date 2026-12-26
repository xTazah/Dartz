import { FLIGHT_PICTURE_ASPECT, MAX_FLIGHT_PICTURE_LENGTH } from "./dartDesign";
import { isInlinePicture, MAX_INLINE_PICTURE_LENGTH } from "./profilePicture";

/** Larger inputs are refused instead of freezing the tab while decoding them. */
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_SOURCE_LENGTH = 25_000_000;

const SIZES = [256, 192, 128, 96, 64, 48, 32];
const QUALITIES = [0.85, 0.7, 0.55, 0.4];

const UNREADABLE = "Couldn't read that image. Try a PNG, JPEG or WebP file.";

/** Scales to fit a `max` square, keeping the aspect ratio and never upscaling. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Largest centred part of a picture with the given width by height. */
export function centerCrop(width: number, height: number, aspect: number) {
  const cropped = { width: Math.min(width, height * aspect), height: Math.min(height, width / aspect) };
  return { x: (width - cropped.width) / 2, y: (height - cropped.height) / 2, ...cropped };
}

/** First encoding within the limit, trying lower quality before a smaller size. */
export function encodeWithinLimit(
  encode: (maxSide: number, quality: number) => string,
  limit = MAX_INLINE_PICTURE_LENGTH
): string {
  for (const size of SIZES) {
    for (const quality of QUALITIES) {
      const result = encode(size, quality);
      if (result.length <= limit) return result;
    }
  }
  throw new Error("Couldn't make that image small enough.");
}

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () =>
      image.naturalWidth && image.naturalHeight ? resolve(image) : reject(new Error(UNREADABLE));
    image.onerror = () => reject(new Error(UNREADABLE));
    image.src = src;
  });
}

function compress(image: HTMLImageElement, limit = MAX_INLINE_PICTURE_LENGTH, aspect?: number): string {
  const { naturalWidth, naturalHeight } = image;
  const part = centerCrop(naturalWidth, naturalHeight, aspect ?? naturalWidth / naturalHeight);
  const canvas = document.createElement("canvas");
  return encodeWithinLimit((maxSide, quality) => {
    const { width, height } = fitWithin(part.width, part.height, maxSide);
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser can't resize images.");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, part.x, part.y, part.width, part.height, 0, 0, width, height);
    const webp = canvas.toDataURL("image/webp", quality);
    if (webp.startsWith("data:image/webp")) return webp;
    // No WebP encoder (Safari). JPEG has no alpha: put white behind the picture, not black.
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    return canvas.toDataURL("image/jpeg", quality);
  }, limit);
}

/**
 * Returns an inline image that fits the limit. One that already does is returned
 * as it is, so small animated GIFs stay animated.
 */
export async function shrinkInlinePicture(value: string): Promise<string> {
  const source = value.trim();
  if (!isInlinePicture(source) || source.length <= MAX_INLINE_PICTURE_LENGTH) return source;
  if (source.length > MAX_SOURCE_LENGTH) throw new Error("That image is too large.");
  return compress(await decode(source));
}

/** Why a chosen file can't be used, or null. */
export function fileError(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith("image/")) return "Please choose an image file.";
  if (file.size > MAX_FILE_BYTES) return "That file is too large (15 MB at most).";
  return null;
}

async function readPicture(file: File): Promise<string> {
  const problem = fileError(file);
  if (problem) throw new Error(problem);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(UNREADABLE));
    reader.readAsDataURL(file);
  });
}

/** Crops the picture to the shape of the dart's flights. */
export async function fileToFlightPicture(file: File): Promise<string> {
  return compress(await decode(await readPicture(file)), MAX_FLIGHT_PICTURE_LENGTH, FLIGHT_PICTURE_ASPECT);
}

export async function fileToProfilePicture(file: File): Promise<string> {
  const source = await readPicture(file);
  if (source.length > MAX_INLINE_PICTURE_LENGTH) return compress(await decode(source));
  await decode(source); // small enough to keep, but make sure it really is an image
  return source;
}
