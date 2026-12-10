import {
  createNotification,
  type NotificationType,
  type StoredNotification,
} from "@/repositories/notificationRepo";

export interface NotifyUserParams {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  claimId?: string;
  itemId?: string;
  matchId?: string;
}

/**
 * Persists notifications in Supabase; the inbox subscribes to Postgres Changes in realtime.
 */
export async function sendUserNotification(params: NotifyUserParams): Promise<StoredNotification> {
  return createNotification({
    userId: params.userId,
    type: params.type,
    title: params.title,
    body: params.body,
    claimId: params.claimId,
    itemId: params.itemId,
    matchId: params.matchId,
  });
}
