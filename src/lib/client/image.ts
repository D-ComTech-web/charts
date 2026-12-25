"use client";

/** Client-side helpers for preparing journal screenshots before storage. */

export interface CompressedImage {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  bytes: number;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read the image file."));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file could not be decoded as an image."));
    img.src = src;
  });
}

/**
 * Resize and re-encode a screenshot to a compact JPEG so it fits comfortably in
 * browser storage and uploads quickly to Supabase Storage / journal_attachments.
 */
export async function compressImage(file: File, maxDim = 1400, quality = 0.82): Promise<CompressedImage> {
  if (!file.type.startsWith("image/")) throw new Error("Only image files (PNG, JPG, WebP…) can be attached.");
  if (file.size > 15 * 1024 * 1024) throw new Error("Image is larger than 15 MB. Please crop or resize it first.");

  const sourceUrl = await blobToDataUrl(file);
  const img = await loadImage(sourceUrl);
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not create a canvas for image compression.");
  // Fill first so transparent PNG screenshots don't turn black in JPEG.
  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", quality));
  if (!blob) throw new Error("Image compression failed in this browser.");
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return { blob, dataUrl, width, height, originalBytes: file.size, bytes: blob.size };
}
