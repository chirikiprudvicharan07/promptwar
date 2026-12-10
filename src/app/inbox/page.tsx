"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { getToken } from "firebase/messaging";
import {
  getClientDb,
  getClientMessagingIfSupported,
  isFirebaseConfigured,
} from "@/repositories/firebaseClient";
import { getClientEnv } from "@/config/env";
import { useAuth } from "@/components/AuthProvider";

interface InboxItem {
  id: string;
  type: string;
  title: string;
  body: string;
  claimId?: string;
  itemId?: string;
  read: boolean;
  createdAt: string;
}

export default function InboxPage() {
  const { user, getIdToken, loading: authLoading } = useAuth();
  const [notifications, setNotifications] = useState<InboxItem[]>([]);
  const [fcmStatus, setFcmStatus] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const configured = isFirebaseConfigured();

  useEffect(() => {
    if (authLoading || !user) return;

    if (configured) {
      const db = getClientDb();
      const q = query(
        collection(db, "notifications"),
        where("userId", "==", user.uid),
        orderBy("createdAt", "desc"),
        limit(30)
      );

      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const next: InboxItem[] = snapshot.docs.map((d) => {
            const data = d.data();
            const createdRaw = data.createdAt as { toDate?: () => Date } | string | undefined;
            const createdAt =
              typeof createdRaw === "object" && createdRaw?.toDate
                ? createdRaw.toDate().toISOString()
                : typeof createdRaw === "string"
                  ? createdRaw
                  : new Date().toISOString();
            return {
              id: d.id,
              type: String(data.type ?? "UPDATE"),
              title: String(data.title ?? ""),
              body: String(data.body ?? ""),
              claimId: typeof data.claimId === "string" ? data.claimId : undefined,
              itemId: typeof data.itemId === "string" ? data.itemId : undefined,
              read: Boolean(data.read),
              createdAt,
            };
          });
          setNotifications(next);
        },
        () => {
          // Fallback to authenticated REST fetch if Firestore rules/index not yet deployed
          void (async () => {
            const token = await getIdToken();
            if (!token) return;
            const res = await fetch("/api/notifications", {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
              const json = (await res.json()) as { notifications?: InboxItem[] };
              setNotifications(json.notifications ?? []);
            }
          })();
        }
      );

      return () => unsubscribe();
    }
  }, [authLoading, user, configured, getIdToken]);

  async function enablePushNotifications() {
    setError(null);
    try {
      const messaging = await getClientMessagingIfSupported();
      if (!messaging) {
        setFcmStatus("Web push notifications are not supported in this browser context.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setFcmStatus("Push notification permission was not granted.");
        return;
      }
      const env = getClientEnv();
      const reg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
      const fcmToken = await getToken(messaging, {
        vapidKey: env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || undefined,
        serviceWorkerRegistration: reg,
      });
      if (!fcmToken) {
        setFcmStatus("Could not obtain an FCM device token.");
        return;
      }
      const idToken = await getIdToken();
      const res = await fetch("/api/notifications/fcm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ token: fcmToken }),
      });
      if (!res.ok) throw new Error("Failed to register push token on server.");
      setFcmStatus("Push notifications enabled via Firebase Cloud Messaging.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enable push notifications.");
    }
  }

  async function markAsRead(notificationId: string) {
    if (!configured) return;
    try {
      await updateDoc(doc(getClientDb(), "notifications", notificationId), { read: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark notification read.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-6 w-6 text-amber-700" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-slate-900">Notification Inbox</h1>
        </div>
        {user && (
          <button
            type="button"
            onClick={() => void enablePushNotifications()}
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Enable Push Alerts (FCM)
          </button>
        )}
      </div>

      {fcmStatus && (
        <p aria-live="polite" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          {fcmStatus}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}

      {!user && !authLoading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          Sign in with Google to receive live match, verification, handover, and recovery alerts.
        </p>
      ) : notifications.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          Your real-time notification inbox is empty. Alerts appear automatically via Firestore
          listeners when matches or claim updates occur.
        </p>
      ) : (
        <ul className="space-y-3" aria-live="polite">
          {notifications.map((n) => (
            <li
              key={n.id}
              className={`rounded-2xl border p-4 shadow-sm ${
                n.read ? "border-slate-200 bg-white" : "border-amber-300 bg-amber-50/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    {n.type}
                  </span>
                  <h2 className="mt-1 text-base font-bold text-slate-900">{n.title}</h2>
                  <p className="mt-0.5 text-sm text-slate-700">{n.body}</p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markAsRead(n.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark read</span>
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
                <span>{new Date(n.createdAt).toLocaleString()}</span>
                {n.claimId && (
                  <Link
                    href={`/claims/${n.claimId}`}
                    className="font-semibold text-amber-800 underline"
                  >
                    Open Claim
                  </Link>
                )}
                {n.itemId && (
                  <Link
                    href={`/items/${n.itemId}`}
                    className="font-semibold text-amber-800 underline"
                  >
                    Open Item
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
