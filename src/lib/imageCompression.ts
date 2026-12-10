"use client";

import { MATCHING_CONFIG } from "@/config/matching";

/**
 * Compresses and re-encodes an image in the browser via Canvas before upload,
 * shrinking bandwidth and stripping client EXIF metadata early.
 */
export async function compressImageInBrowser(file: File): Promise<Blob> {
  if (
    !MATCHING_CONFIG.uploads.allowedMimeTypes.includes(
      file.type as "image/jpeg" | "image/png" | "image/webp"
    )
  ) {
    throw new Error("Please upload a JPEG, PNG, or WebP image.");
  }
  if (file.size > MATCHING_CONFIG.uploads.maxBytes * 2) {
    throw new Error("Selected image is too large to process (max 10 MB before compression).");
  }

  const bitmap = await createImageBitmap(file);
  const maxDim = MATCHING_CONFIG.uploads.maxImageDimensionPx;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const targetW = Math.max(1, Math.round(bitmap.width * scale));
  const targetH = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Canvas 2D context is unavailable.");
  }

  ctx.drawImage(bitmap, 0, 0, targetW, targetH);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", 0.82);
  });

  if (!blob) {
    throw new Error("Failed to compress image in browser.");
  }

  return blob;
}
