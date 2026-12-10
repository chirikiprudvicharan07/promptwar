import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "./firebaseAdmin";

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

const NOTIFICATIONS_COLLECTION = "notifications";
const USERS_COLLECTION = "users";

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

export async function createNotification(
  input: Omit<StoredNotification, "id" | "read" | "createdAt">
): Promise<StoredNotification> {
  const ref = getAdminDb().collection(NOTIFICATIONS_COLLECTION).doc();
  const nowIso = new Date().toISOString();
  await ref.set({
    ...input,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
  return {
    id: ref.id,
    ...input,
    read: false,
    createdAt: nowIso,
  };
}

export async function getUserFcmTokens(userId: string): Promise<string[]> {
  const doc = await getAdminDb().collection(USERS_COLLECTION).doc(userId).get();
  if (!doc.exists) return [];
  const tokens = doc.data()?.fcmTokens;
  return Array.isArray(tokens) ? (tokens as string[]) : [];
}

export async function registerUserFcmToken(
  userId: string,
  displayName: string,
  token: string
): Promise<void> {
  await getAdminDb()
    .collection(USERS_COLLECTION)
    .doc(userId)
    .set(
      {
        displayName,
        fcmTokens: FieldValue.arrayUnion(token),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
}

export async function listUserNotifications(
  userId: string,
  limit = 30
): Promise<StoredNotification[]> {
  const snap = await getAdminDb()
    .collection(NOTIFICATIONS_COLLECTION)
    .where("userId", "==", userId)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  return snap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      userId: String(d.userId ?? ""),
      claimId: typeof d.claimId === "string" ? d.claimId : undefined,
      itemId: typeof d.itemId === "string" ? d.itemId : undefined,
      matchId: typeof d.matchId === "string" ? d.matchId : undefined,
      type: d.type as NotificationType,
      title: String(d.title ?? ""),
      body: String(d.body ?? ""),
      read: Boolean(d.read),
      createdAt: toIso(d.createdAt),
    };
  });
}
