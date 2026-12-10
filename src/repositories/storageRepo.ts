import { getAdminStorage } from "./firebaseAdmin";
import { ForbiddenError } from "@/domain/errors";

export async function uploadSanitizedImage(
  ownerId: string,
  uploadId: string,
  buffer: Buffer,
  mimeType: "image/webp"
): Promise<string> {
  const storagePath = `items/${ownerId}/${uploadId}/photo.webp`;
  const bucket = getAdminStorage().bucket();
  const file = bucket.file(storagePath);

  await file.save(buffer, {
    contentType: mimeType,
    resumable: false,
    metadata: {
      cacheControl: "private, max-age=3600",
    },
  });

  return storagePath;
}

export async function downloadImageBytes(storagePath: string): Promise<Buffer> {
  const bucket = getAdminStorage().bucket();
  const [bytes] = await bucket.file(storagePath).download();
  return bytes;
}

export async function getSignedReadUrl(
  storagePath: string,
  expiresMinutes = 15
): Promise<string | null> {
  if (!storagePath) return null;

  // In local emulator mode, signed URLs are unavailable; return emulator download URL
  if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    const bucketName = getAdminStorage().bucket().name;
    const encoded = encodeURIComponent(storagePath);
    return `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${bucketName}/o/${encoded}?alt=media`;
  }

  try {
    const bucket = getAdminStorage().bucket();
    const [url] = await bucket.file(storagePath).getSignedUrl({
      action: "read",
      expires: Date.now() + expiresMinutes * 60_000,
    });
    return url;
  } catch {
    return null;
  }
}

export function assertStoragePathOwnership(storagePath: string, uid: string): void {
  const expectedPrefix = `items/${uid}/`;
  if (!storagePath.startsWith(expectedPrefix) || storagePath.includes("..")) {
    throw new ForbiddenError("Photo storage path does not belong to the authenticated user.");
  }
}
