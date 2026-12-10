import { getAdminMessaging } from "@/repositories/firebaseAdmin";
import {
  createNotification,
  getUserFcmTokens,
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
 * Dual-delivers notifications: persists to the Firestore in-app inbox (observed via
 * real-time onSnapshot listeners) and dispatches FCM web push to registered device tokens.
 */
export async function sendUserNotification(params: NotifyUserParams): Promise<StoredNotification> {
  const stored = await createNotification({
    userId: params.userId,
    type: params.type,
    title: params.title,
    body: params.body,
    claimId: params.claimId,
    itemId: params.itemId,
    matchId: params.matchId,
  });

  try {
    const tokens = await getUserFcmTokens(params.userId);
    if (tokens.length > 0) {
      await getAdminMessaging().sendEachForMulticast({
        tokens,
        notification: {
          title: params.title,
          body: params.body,
        },
        data: {
          type: params.type,
          ...(params.claimId ? { claimId: params.claimId } : {}),
          ...(params.itemId ? { itemId: params.itemId } : {}),
          ...(params.matchId ? { matchId: params.matchId } : {}),
        },
      });
    }
  } catch (err) {
    // Do not fail domain workflow if FCM credentials or device tokens are stale
    console.warn("FCM push delivery skipped/failed for user", params.userId, err);
  }

  return stored;
}
