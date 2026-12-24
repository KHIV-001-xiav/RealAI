export const AVATAR_MAX_EDGE = 512;
export const PHOTO_MAX_BYTES = 1024 * 1024;
export const DECODE_MAX_EDGE = 2048;

export type CropState = {
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export type DecodedPhoto = {
  source: CanvasImageSource;
  width: number;
  height: number;
  previewUrl: string;
  close: () => void;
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

export function fitWithinEdge(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((value) => {
      if (!value) reject(new Error("crop"));
      else resolve(value);
    }, "image/jpeg", quality);
  });
}

export async function jpegUnderLimit(canvas: HTMLCanvasElement, maxBytes = PHOTO_MAX_BYTES): Promise<Blob> {
  let quality = 0.86;
  let blob = await canvasToJpeg(canvas, quality);
  while (blob.size > maxBytes && quality > 0.5) {
    quality -= 0.12;
    blob = await canvasToJpeg(canvas, quality);
  }
  if (blob.size > maxBytes) throw new Error("too_large");
  return blob;
}

function drawDecodedToCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("crop");
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

export async function compressImageToSquare(
  image: CanvasImageSource & { width: number; height: number },
  crop: CropState,
  viewSize: number,
  maxEdge = AVATAR_MAX_EDGE,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = maxEdge;
  canvas.height = maxEdge;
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
  context.drawImage(image, rect.sx, rect.sy, rect.size, rect.size, 0, 0, maxEdge, maxEdge);
  return jpegUnderLimit(canvas);
}

export async function compressPhotoAsIs(photo: DecodedPhoto, maxEdge = AVATAR_MAX_EDGE): Promise<Blob> {
  const size = Math.min(photo.width, photo.height);
  const sx = (photo.width - size) / 2;
  const sy = (photo.height - size) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = maxEdge;
  canvas.height = maxEdge;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("crop");
  context.drawImage(photo.source, sx, sy, size, size, 0, 0, maxEdge, maxEdge);
  return jpegUnderLimit(canvas);
}

function loadHtmlImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
    image.dataset.objectUrl = url;
  });
}

export async function decodePhotoFile(file: Blob): Promise<DecodedPhoto> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
      const fitted = fitWithinEdge(bitmap.width, bitmap.height, DECODE_MAX_EDGE);
      const canvas = drawDecodedToCanvas(bitmap, fitted.width, fitted.height);
      bitmap.close();
      const previewUrl = canvas.toDataURL("image/jpeg", 0.86);
      return {
        source: canvas,
        width: canvas.width,
        height: canvas.height,
        previewUrl,
        close: () => undefined,
      };
    } catch {
      // Fall through to the image element path for older phones.
    }
  }

  const image = await loadHtmlImage(file);
  const fitted = fitWithinEdge(image.naturalWidth || image.width, image.naturalHeight || image.height, DECODE_MAX_EDGE);
  const canvas = drawDecodedToCanvas(image, fitted.width, fitted.height);
  const objectUrl = image.dataset.objectUrl;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  const previewUrl = canvas.toDataURL("image/jpeg", 0.86);
  return {
    source: canvas,
    width: canvas.width,
    height: canvas.height,
    previewUrl,
    close: () => undefined,
  };
}
