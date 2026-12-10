import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "./firebaseAdmin";
import type {
  GeoLocation,
  ItemCategory,
  ItemType,
  PublicItemView,
  RecoveryState,
  RouteStop,
} from "@/domain/schemas";

export interface StoredItem {
  id: string;
  ownerId: string;
  type: ItemType;
  status: RecoveryState;
  category: ItemCategory;
  title: string;
  description: string;
  occurredAt: string;
  location: GeoLocation;
  routeStops?: RouteStop[];
  photo: {
    storagePath: string;
    mimeType: string;
    altText: string;
    hasPhoto: boolean;
  } | null;
  publicAttributes: {
    category: ItemCategory;
    brand: string | null;
    colour: string | null;
    publicSummary: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PrivateItemDetails {
  distinguishingMarks: string[];
  visibleText: string[];
  sensitiveDetails: string[];
  rawImagePath: string | null;
}

export interface CreateItemRecordParams {
  id: string;
  item: Omit<StoredItem, "id" | "createdAt" | "updatedAt">;
  privateDetails: PrivateItemDetails;
  embedding: number[];
}

const ITEMS_COLLECTION = "items";

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

function docToStoredItem(id: string, data: FirebaseFirestore.DocumentData): StoredItem {
  return {
    id,
    ownerId: String(data.ownerId ?? ""),
    type: data.type as ItemType,
    status: data.status as RecoveryState,
    category: data.category as ItemCategory,
    title: String(data.title ?? ""),
    description: String(data.description ?? ""),
    occurredAt: toIsoString(data.occurredAt),
    location: data.location as GeoLocation,
    routeStops: Array.isArray(data.routeStops) ? (data.routeStops as RouteStop[]) : undefined,
    photo: (data.photo as StoredItem["photo"]) ?? null,
    publicAttributes: data.publicAttributes as StoredItem["publicAttributes"],
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function toPublicItemView(item: StoredItem, signedUrl: string | null): PublicItemView {
  return {
    id: item.id,
    ownerId: item.ownerId,
    type: item.type,
    status: item.status,
    category: item.category,
    title: item.title,
    description: item.description,
    occurredAt: item.occurredAt,
    location: item.location,
    routeStops: item.routeStops,
    photo: item.photo
      ? {
          hasPhoto: item.photo.hasPhoto,
          altText: item.photo.altText,
          signedUrl,
        }
      : null,
    publicAttributes: item.publicAttributes,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function createItemWithPrivateDetails(
  params: CreateItemRecordParams
): Promise<StoredItem> {
  const db = getAdminDb();
  const itemRef = db.collection(ITEMS_COLLECTION).doc(params.id);
  const privateRef = itemRef.collection("private").doc("details");
  const now = FieldValue.serverTimestamp();
  const nowIso = new Date().toISOString();

  const batch = db.batch();
  batch.set(itemRef, {
    ...params.item,
    occurredAt: Timestamp.fromDate(new Date(params.item.occurredAt)),
    embedding: FieldValue.vector(params.embedding),
    createdAt: now,
    updatedAt: now,
  });
  batch.set(privateRef, {
    ...params.privateDetails,
    createdAt: now,
  });

  await batch.commit();

  return {
    id: params.id,
    ...params.item,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function getItemById(id: string): Promise<StoredItem | null> {
  const doc = await getAdminDb().collection(ITEMS_COLLECTION).doc(id).get();
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data) return null;
  return docToStoredItem(doc.id, data);
}

export async function getPrivateItemDetails(id: string): Promise<PrivateItemDetails | null> {
  const doc = await getAdminDb()
    .collection(ITEMS_COLLECTION)
    .doc(id)
    .collection("private")
    .doc("details")
    .get();
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data) return null;
  return {
    distinguishingMarks: Array.isArray(data.distinguishingMarks)
      ? (data.distinguishingMarks as string[])
      : [],
    visibleText: Array.isArray(data.visibleText) ? (data.visibleText as string[]) : [],
    sensitiveDetails: Array.isArray(data.sensitiveDetails)
      ? (data.sensitiveDetails as string[])
      : [],
    rawImagePath: typeof data.rawImagePath === "string" ? data.rawImagePath : null,
  };
}

export async function getItemEmbedding(id: string): Promise<number[] | null> {
  const doc = await getAdminDb().collection(ITEMS_COLLECTION).doc(id).get();
  if (!doc.exists) return null;
  const raw = doc.data()?.embedding as { toArray?: () => number[] } | number[] | undefined;
  if (!raw) return null;
  if (Array.isArray(raw)) return raw;
  if (typeof raw.toArray === "function") return raw.toArray();
  return null;
}

export async function updateItemStatus(id: string, status: RecoveryState): Promise<void> {
  await getAdminDb().collection(ITEMS_COLLECTION).doc(id).update({
    status,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export interface ListItemsQuery {
  type?: ItemType;
  category?: ItemCategory;
  ownerId?: string;
  limit: number;
  cursor?: string;
}

export async function listItems(queryParams: ListItemsQuery): Promise<{
  items: StoredItem[];
  nextCursor: string | null;
}> {
  let query: FirebaseFirestore.Query = getAdminDb().collection(ITEMS_COLLECTION);

  if (queryParams.type) {
    query = query.where("type", "==", queryParams.type);
  }
  if (queryParams.category) {
    query = query.where("category", "==", queryParams.category);
  }
  if (queryParams.ownerId) {
    query = query.where("ownerId", "==", queryParams.ownerId);
  }

  query = query.orderBy("createdAt", "desc");

  if (queryParams.cursor) {
    const cursorDoc = await getAdminDb().collection(ITEMS_COLLECTION).doc(queryParams.cursor).get();
    if (cursorDoc.exists) {
      query = query.startAfter(cursorDoc);
    }
  }

  const snap = await query.limit(queryParams.limit + 1).get();
  const hasMore = snap.docs.length > queryParams.limit;
  const pageDocs = hasMore ? snap.docs.slice(0, queryParams.limit) : snap.docs;

  const items = pageDocs.map((doc) => docToStoredItem(doc.id, doc.data()));
  const lastDoc = pageDocs[pageDocs.length - 1];

  return {
    items,
    nextCursor: hasMore && lastDoc ? lastDoc.id : null,
  };
}

/**
 * Stage 2 Firestore Vector Search using COSINE similarity, pre-filtered by opposite type and category.
 */
export async function findNearestVectorCandidates(params: {
  targetType: ItemType;
  category: ItemCategory;
  queryVector: number[];
  limit: number;
}): Promise<Array<{ item: StoredItem; vectorDistance: number }>> {
  const baseQuery = getAdminDb()
    .collection(ITEMS_COLLECTION)
    .where("type", "==", params.targetType)
    .where("category", "==", params.category);

  const vectorQuery = baseQuery.findNearest({
    vectorField: "embedding",
    queryVector: params.queryVector,
    limit: params.limit,
    distanceMeasure: "COSINE",
    distanceResultField: "_vectorDistance",
  });

  const snap = await vectorQuery.get();
  return snap.docs.map((doc) => {
    const data = doc.data();
    const rawDist = typeof data._vectorDistance === "number" ? data._vectorDistance : 1;
    return {
      item: docToStoredItem(doc.id, data),
      vectorDistance: rawDist,
    };
  });
}
