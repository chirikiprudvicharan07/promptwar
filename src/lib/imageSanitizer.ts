import sharp from "sharp";
import { MATCHING_CONFIG } from "@/config/matching";
import { ValidationError } from "@/domain/errors";

export type AllowedImageMime = (typeof MATCHING_CONFIG.uploads.allowedMimeTypes)[number];

/**
 * Inspects leading magic bytes so spoofed Content-Type headers or extensions are rejected.
 */
export function detectImageMimeFromMagicBytes(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" .... "WEBP"
  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  if (riff === "RIFF" && webp === "WEBP") {
    return "image/webp";
  }

  return null;
}

export interface SanitizedImageResult {
  buffer: Buffer;
  mimeType: "image/webp";
  width: number;
  height: number;
}

/**
 * Validates size & magic bytes, auto-orients, caps dimensions, and re-encodes to WebP
 * without preserving EXIF/GPS/IPTC/XMP metadata.
 */
export async function validateAndSanitizeImage(input: Buffer): Promise<SanitizedImageResult> {
  if (input.byteLength === 0) {
    throw new ValidationError("Uploaded file is empty.");
  }
  if (input.byteLength > MATCHING_CONFIG.uploads.maxBytes) {
    throw new ValidationError(
      `Image exceeds maximum size of ${Math.round(MATCHING_CONFIG.uploads.maxBytes / (1024 * 1024))} MB.`
    );
  }

  const detectedMime = detectImageMimeFromMagicBytes(input);
  if (!detectedMime) {
    throw new ValidationError(
      "Unsupported file format. Only JPEG, PNG, and WebP images are allowed."
    );
  }

  try {
    const maxDim = MATCHING_CONFIG.uploads.maxImageDimensionPx;
    const { data, info } = await sharp(input, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({
        width: maxDim,
        height: maxDim,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    return {
      buffer: data,
      mimeType: "image/webp",
      width: info.width,
      height: info.height,
    };
  } catch {
    throw new ValidationError("Uploaded image could not be decoded safely.");
  }
}
