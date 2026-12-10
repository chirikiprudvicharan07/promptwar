import { getSupabaseAdminClient } from "./supabaseClients";
import { throwIfSupabaseError } from "./supabaseResult";
import { ForbiddenError } from "@/domain/errors";

const ITEM_PHOTOS_BUCKET = "item-photos";

export async function uploadSanitizedImage(
  ownerId: string,
  uploadId: string,
  buffer: Buffer,
  mimeType: "image/webp"
): Promise<string> {
  const storagePath = `items/${ownerId}/${uploadId}/photo.webp`;
  const { error } = await getSupabaseAdminClient()
    .storage.from(ITEM_PHOTOS_BUCKET)
    .upload(storagePath, buffer, {
      contentType: mimeType,
      cacheControl: "3600",
      upsert: false,
    });
  throwIfSupabaseError(error, "photo upload");
  return storagePath;
}

export async function downloadImageBytes(storagePath: string): Promise<Buffer> {
  const { data, error } = await getSupabaseAdminClient()
    .storage.from(ITEM_PHOTOS_BUCKET)
    .download(storagePath);
  throwIfSupabaseError(error, "photo download");
  if (!data) throw new Error("Supabase photo download returned no data.");
  return Buffer.from(await data.arrayBuffer());
}

export async function getSignedReadUrl(
  storagePath: string,
  expiresMinutes = 15
): Promise<string | null> {
  if (!storagePath) return null;
  const { data, error } = await getSupabaseAdminClient()
    .storage.from(ITEM_PHOTOS_BUCKET)
    .createSignedUrl(storagePath, expiresMinutes * 60);
  throwIfSupabaseError(error, "signed photo URL creation");
  if (!data?.signedUrl) throw new Error("Supabase did not return a signed photo URL.");
  return data.signedUrl;
}

export function assertStoragePathOwnership(storagePath: string, uid: string): void {
  const expectedPrefix = `items/${uid}/`;
  if (!storagePath.startsWith(expectedPrefix) || storagePath.includes("..")) {
    throw new ForbiddenError("Photo storage path does not belong to the authenticated user.");
  }
}
