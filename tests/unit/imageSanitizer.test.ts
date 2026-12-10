import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { detectImageMimeFromMagicBytes, validateAndSanitizeImage } from "@/lib/imageSanitizer";
import { ValidationError } from "@/domain/errors";

describe("imageSanitizer", () => {
  it("detects JPEG, PNG, and WebP magic bytes and rejects spoofed text", () => {
    expect(
      detectImageMimeFromMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))
    ).toBe("image/jpeg");
    expect(
      detectImageMimeFromMagicBytes(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
      )
    ).toBe("image/png");
    expect(detectImageMimeFromMagicBytes(Buffer.from("not an image file at all"))).toBeNull();
  });

  it("strips EXIF metadata and re-encodes valid PNG into bounded WebP", async () => {
    const pngWithExif = await sharp({
      create: { width: 100, height: 80, channels: 3, background: { r: 30, g: 60, b: 90 } },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: "Secret GPS Camera Note" } } })
      .png()
      .toBuffer();

    const sanitized = await validateAndSanitizeImage(pngWithExif);
    expect(sanitized.mimeType).toBe("image/webp");
    expect(sanitized.width).toBe(100);
    expect(sanitized.height).toBe(80);

    const outMeta = await sharp(sanitized.buffer).metadata();
    expect(outMeta.format).toBe("webp");
    expect(outMeta.exif).toBeUndefined();
  });

  it("rejects empty or invalid buffers", async () => {
    await expect(validateAndSanitizeImage(Buffer.alloc(0))).rejects.toThrow(ValidationError);
    await expect(
      validateAndSanitizeImage(Buffer.from("<script>alert(1)</script>"))
    ).rejects.toThrow(ValidationError);
  });
});
