import { randomUUID } from "node:crypto";
import type { AuthenticatedUser } from "./authService";
import { enforceRateLimit } from "./rateLimitService";
import { extractItemWithGemini } from "@/ai/extractItem";
import { embedItemWithGemini } from "@/ai/embedItem";
import { NotFoundError } from "@/domain/errors";
import type { CreateItemInput, ItemCategory, ItemType, PublicItemView } from "@/domain/schemas";
import {
  createItemWithPrivateDetails,
  getItemById,
  listItems,
  toPublicItemView,
  type StoredItem,
} from "@/repositories/itemRepo";
import {
  assertStoragePathOwnership,
  downloadImageBytes,
  getSignedReadUrl,
} from "@/repositories/storageRepo";
import { runMatchingPipeline } from "./matchingService";

/**
 * Determines whether a requester may view the full photo URL of an item.
 * FOUND item photos are strictly hidden from non-owners until ownership is VERIFIED.
 */
async function resolveAuthorizedPhotoUrl(
  item: StoredItem,
  requesterUid: string | null,
  hasVerifiedClaim = false
): Promise<string | null> {
  if (!item.photo?.hasPhoto || !item.photo.storagePath) {
    return null;
  }
  if (item.type === "LOST") {
    return getSignedReadUrl(item.photo.storagePath);
  }
  if (requesterUid && (item.ownerId === requesterUid || hasVerifiedClaim)) {
    return getSignedReadUrl(item.photo.storagePath);
  }
  return null;
}

export async function reportNewItem(
  user: AuthenticatedUser,
  input: CreateItemInput
): Promise<PublicItemView> {
  enforceRateLimit("aiExtract", user.uid);

  let imageBytes: Buffer | undefined;
  let storagePath: string | null = null;
  let mimeType: string | null = null;

  if (input.photoStoragePath) {
    assertStoragePathOwnership(input.photoStoragePath, user.uid);
    storagePath = input.photoStoragePath;
    mimeType = input.photoMimeType ?? "image/webp";
    imageBytes = await downloadImageBytes(storagePath);
  }

  const extraction = await extractItemWithGemini({
    type: input.type,
    reportedCategory: input.category,
    title: input.title,
    description: input.description,
    locationLabel: input.location.label,
    imageBytes,
    imageMimeType: mimeType ?? undefined,
  });

  const embedding = await embedItemWithGemini({
    type: input.type,
    title: input.title,
    description: input.description,
    extraction,
    imageBytes,
    imageMimeType: mimeType ?? undefined,
  });

  const itemId = randomUUID();
  const stored = await createItemWithPrivateDetails({
    id: itemId,
    item: {
      ownerId: user.uid,
      type: input.type,
      status: "REPORTED",
      category: input.category,
      title: input.title,
      description: input.description,
      occurredAt: input.occurredAt,
      location: input.location,
      ...(input.routeStops && input.routeStops.length > 0 ? { routeStops: input.routeStops } : {}),
      photo: storagePath
        ? {
            storagePath,
            mimeType: mimeType ?? "image/webp",
            altText: extraction.imageAltText,
            hasPhoto: true,
          }
        : null,
      publicAttributes: {
        category: input.category,
        brand: extraction.brand,
        colour: extraction.colour,
        publicSummary: extraction.publicSummary,
      },
    },
    privateDetails: {
      distinguishingMarks: extraction.distinguishingMarks,
      visibleText: extraction.visibleText,
      sensitiveDetails: extraction.sensitiveDetails,
      rawImagePath: storagePath,
    },
    embedding,
  });

  try {
    const matches = await runMatchingPipeline({
      itemId: stored.id,
      embedding,
      sourceItem: stored,
    });
    if (matches.length > 0) {
      stored.status = "MATCH_FOUND";
    }
  } catch (err) {
    // Do not discard a newly saved item report if vector index / matching temporarily fails;
    // the user can re-trigger matching from the item page.
    console.warn("Auto-matching deferred for item", stored.id, err);
  }

  const signedUrl = await resolveAuthorizedPhotoUrl(stored, user.uid);
  return toPublicItemView(stored, signedUrl);
}

export async function getPublicItemForUser(
  itemId: string,
  requesterUid: string | null,
  hasVerifiedClaim = false
): Promise<PublicItemView> {
  const item = await getItemById(itemId);
  if (!item) {
    throw new NotFoundError("Item");
  }
  const signedUrl = await resolveAuthorizedPhotoUrl(item, requesterUid, hasVerifiedClaim);
  return toPublicItemView(item, signedUrl);
}

export async function listPublicItemsForUser(params: {
  requesterUid: string | null;
  type?: ItemType;
  category?: ItemCategory;
  ownerOnly?: boolean;
  limit: number;
  cursor?: string;
}): Promise<{ items: PublicItemView[]; nextCursor: string | null }> {
  const { items, nextCursor } = await listItems({
    type: params.type,
    category: params.category,
    ownerId: params.ownerOnly && params.requesterUid ? params.requesterUid : undefined,
    limit: params.limit,
    cursor: params.cursor,
  });

  const views = await Promise.all(
    items.map(async (item) => {
      const url = await resolveAuthorizedPhotoUrl(item, params.requesterUid);
      return toPublicItemView(item, url);
    })
  );

  return { items: views, nextCursor };
}
