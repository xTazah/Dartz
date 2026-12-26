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
