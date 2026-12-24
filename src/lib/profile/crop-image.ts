export const AVATAR_MAX_EDGE = 512;

export type CropState = {
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function coverScale(imageWidth: number, imageHeight: number, viewSize: number, zoom: number): number {
  const base = Math.max(viewSize / imageWidth, viewSize / imageHeight);
  return base * Math.max(1, zoom);
}

export function cropSourceRect(input: {
  imageWidth: number;
  imageHeight: number;
  viewSize: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}): { sx: number; sy: number; size: number } {
  const scale = coverScale(input.imageWidth, input.imageHeight, input.viewSize, input.zoom);
  const size = input.viewSize / scale;
  const maxX = Math.max(0, input.imageWidth - size);
  const maxY = Math.max(0, input.imageHeight - size);
  const sx = clamp((input.imageWidth - size) / 2 - input.offsetX / scale, 0, maxX);
  const sy = clamp((input.imageHeight - size) / 2 - input.offsetY / scale, 0, maxY);
  return { sx, sy, size };
}

export async function compressImageToSquare(
  image: CanvasImageSource & { width: number; height: number },
  crop: CropState,
  viewSize: number,
  maxEdge = AVATAR_MAX_EDGE,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const edge = Math.min(maxEdge, viewSize);
  canvas.width = edge;
  canvas.height = edge;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("crop");
  const rect = cropSourceRect({
    imageWidth: image.width,
    imageHeight: image.height,
    viewSize,
    zoom: crop.zoom,
    offsetX: crop.offsetX,
    offsetY: crop.offsetY,
  });
  context.drawImage(image, rect.sx, rect.sy, rect.size, rect.size, 0, 0, edge, edge);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((value) => resolve(value), "image/jpeg", 0.86);
  });
  if (!blob) throw new Error("crop");
  return blob;
}

export function loadHtmlImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
  });
}
