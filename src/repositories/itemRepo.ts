import { getSupabaseAdminClient } from "./supabaseClients";
import { throwIfSupabaseError } from "./supabaseResult";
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

type ItemRow = Record<string, unknown>;

function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function docToStoredItem(row: ItemRow): StoredItem {
  const location = asObject(row.location);
  const photo = row.photo ? asObject(row.photo) : null;
  const attributes = asObject(row.public_attributes);
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    type: row.type as ItemType,
    status: row.status as RecoveryState,
    category: row.category as ItemCategory,
    title: String(row.title ?? ""),
    description: String(row.description ?? ""),
    occurredAt: String(row.occurred_at),
    location: {
      lat: Number(location.lat),
      lng: Number(location.lng),
      label: String(location.label ?? ""),
    },
    routeStops: Array.isArray(row.route_stops) ? (row.route_stops as RouteStop[]) : undefined,
    photo: photo
      ? {
          storagePath: String(photo.storagePath ?? ""),
          mimeType: String(photo.mimeType ?? "image/webp"),
          altText: String(photo.altText ?? ""),
          hasPhoto: Boolean(photo.hasPhoto),
        }
      : null,
    publicAttributes: {
      category: attributes.category as ItemCategory,
      brand: typeof attributes.brand === "string" ? attributes.brand : null,
      colour: typeof attributes.colour === "string" ? attributes.colour : null,
      publicSummary: String(attributes.publicSummary ?? ""),
    },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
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
  const { error } = await getSupabaseAdminClient().rpc("create_item_with_private_details", {
    p_id: params.id,
    p_item: params.item,
    p_private_details: params.privateDetails,
    p_embedding: `[${params.embedding.join(",")}]`,
  });
  throwIfSupabaseError(error, "item creation");
  const now = new Date().toISOString();
  return { id: params.id, ...params.item, createdAt: now, updatedAt: now };
}

export async function getItemById(id: string): Promise<StoredItem | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("items")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  throwIfSupabaseError(error, "item lookup");
  return data ? docToStoredItem(data as ItemRow) : null;
}

export async function getPrivateItemDetails(id: string): Promise<PrivateItemDetails | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("private_item_details")
    .select("*")
    .eq("item_id", id)
    .maybeSingle();
  throwIfSupabaseError(error, "private item lookup");
  if (!data) return null;
  const row = data as ItemRow;
  return {
    distinguishingMarks: asStringArray(row.distinguishing_marks),
    visibleText: asStringArray(row.visible_text),
    sensitiveDetails: asStringArray(row.sensitive_details),
    rawImagePath: typeof row.raw_image_path === "string" ? row.raw_image_path : null,
  };
}

export async function getItemEmbedding(id: string): Promise<number[] | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("items")
    .select("embedding")
    .eq("id", id)
    .maybeSingle();
  throwIfSupabaseError(error, "item embedding lookup");
  if (!data) return null;
  const raw = (data as ItemRow).embedding;
  if (Array.isArray(raw) && raw.every((value) => typeof value === "number")) {
    return raw as number[];
  }
  if (typeof raw === "string" && raw.startsWith("[") && raw.endsWith("]")) {
    const vector = raw.slice(1, -1).split(",").map(Number);
    if (vector.every(Number.isFinite)) return vector;
  }
  throw new Error("Supabase returned an invalid item embedding.");
}

export async function updateItemStatus(id: string, status: RecoveryState): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from("items")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);
  throwIfSupabaseError(error, "item status update");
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
  const client = getSupabaseAdminClient();
  let query = client.from("items").select("*");
  if (queryParams.type) query = query.eq("type", queryParams.type);
  if (queryParams.category) query = query.eq("category", queryParams.category);
  if (queryParams.ownerId) query = query.eq("owner_id", queryParams.ownerId);

  if (queryParams.cursor) {
    const cursor = await client
      .from("items")
      .select("created_at")
      .eq("id", queryParams.cursor)
      .maybeSingle();
    throwIfSupabaseError(cursor.error, "item cursor lookup");
    if (cursor.data) query = query.lt("created_at", cursor.data.created_at);
  }

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .limit(queryParams.limit + 1);
  throwIfSupabaseError(error, "item listing");
  const rows = (data ?? []) as ItemRow[];
  const hasMore = rows.length > queryParams.limit;
  const page = hasMore ? rows.slice(0, queryParams.limit) : rows;
  return {
    items: page.map(docToStoredItem),
    nextCursor: hasMore ? String(page[page.length - 1]?.id ?? "") || null : null,
  };
}

export async function findNearestVectorCandidates(params: {
  targetType: ItemType;
  category: ItemCategory;
  queryVector: number[];
  limit: number;
}): Promise<Array<{ item: StoredItem; vectorDistance: number }>> {
  const { data, error } = await getSupabaseAdminClient().rpc("find_nearest_vector_candidates", {
    p_target_type: params.targetType,
    p_category: params.category,
    p_query_embedding: `[${params.queryVector.join(",")}]`,
    p_limit: params.limit,
  });
  throwIfSupabaseError(error, "vector search");
  return (data ?? []).map((candidate: { item: ItemRow; vector_distance: number }) => ({
    item: docToStoredItem(candidate.item),
    vectorDistance: Number(candidate.vector_distance),
  }));
}
