import { getSupabaseAdminClient } from "./supabaseClients";
import { throwIfSupabaseError } from "./supabaseResult";

export type NotificationType =
  "MATCH_FOUND" | "VERIFICATION_RESULT" | "HANDOVER_PROPOSED" | "RECOVERED";

export interface StoredNotification {
  id: string;
  userId: string;
  claimId?: string;
  itemId?: string;
  matchId?: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

type NotificationRow = Record<string, unknown>;

function toNotification(row: NotificationRow): StoredNotification {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    claimId: typeof row.claim_id === "string" ? row.claim_id : undefined,
    itemId: typeof row.item_id === "string" ? row.item_id : undefined,
    matchId: typeof row.match_id === "string" ? row.match_id : undefined,
    type: row.type as NotificationType,
    title: String(row.title ?? ""),
    body: String(row.body ?? ""),
    read: Boolean(row.read),
    createdAt: String(row.created_at),
  };
}

export async function createNotification(
  input: Omit<StoredNotification, "id" | "read" | "createdAt">
): Promise<StoredNotification> {
  const { data, error } = await getSupabaseAdminClient()
    .from("notifications")
    .insert({
      user_id: input.userId,
      claim_id: input.claimId ?? null,
      item_id: input.itemId ?? null,
      match_id: input.matchId ?? null,
      type: input.type,
      title: input.title,
      body: input.body,
    })
    .select("*")
    .single();
  throwIfSupabaseError(error, "notification creation");
  return toNotification(data as NotificationRow);
}

export async function listUserNotifications(
  userId: string,
  limit = 30
): Promise<StoredNotification[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("notifications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  throwIfSupabaseError(error, "notification listing");
  return ((data ?? []) as NotificationRow[]).map(toNotification);
}

export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  const { data, error } = await getSupabaseAdminClient()
    .from("notifications")
    .update({ read: true })
    .eq("id", notificationId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  throwIfSupabaseError(error, "notification update");
  if (!data) throw new Error("Notification not found for this user.");
}
