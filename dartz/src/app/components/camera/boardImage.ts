import type { BoardView } from "@/app/vision/types";

function canvasOf(view: BoardView): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = view.size;
  drawBoardView(canvas, view);
  return canvas;
}

export function drawBoardView(canvas: HTMLCanvasElement, view: BoardView): void {
  const image = new ImageData(view.size, view.size);
  image.data.set(view.data);
  canvas.getContext("2d")?.putImageData(image, 0, 0);
}

export const boardViewToDataUrl = (view: BoardView): string => canvasOf(view).toDataURL("image/jpeg", 0.92);

export async function boardViewFromDataUrl(url: string): Promise<BoardView> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const size = image.naturalWidth;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return { data: context.getImageData(0, 0, size, size).data, size };
}

/** Must not exceed the limit of SendCameraPicture on the game server. */
const MAX_SENT_LENGTH = 60_000;
const SENT_SIZES: [size: number, quality: number][] = [
  [640, 0.7],
  [640, 0.5],
  [480, 0.55],
  [400, 0.4],
];

/** Small enough to be sent to the device that is played on, as detailed as that allows. */
export function boardViewToSend(view: BoardView): string | null {
  const full = canvasOf(view);
  for (const [size, quality] of SENT_SIZES) {
    let canvas = full;
    if (size < view.size) {
      canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d")?.drawImage(full, 0, 0, size, size);
    }
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= MAX_SENT_LENGTH) return url;
  }
  return null;
}
