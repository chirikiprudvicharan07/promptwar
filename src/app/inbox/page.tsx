"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { getSupabaseBrowserClient } from "@/repositories/supabaseClients";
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

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string;
  claim_id: string | null;
  item_id: string | null;
  read: boolean;
  created_at: string;
}

function toInboxItem(row: NotificationRow): InboxItem {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    claimId: row.claim_id ?? undefined,
    itemId: row.item_id ?? undefined,
    read: row.read,
    createdAt: row.created_at,
  };
}

export default function InboxPage() {
  const { user, getIdToken, loading: authLoading } = useAuth();
  const [notifications, setNotifications] = useState<InboxItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    void (async () => {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const response = await fetch("/api/notifications", {
          headers: { Authorization: "Bearer " + token },
        });
        const json = (await response.json()) as {
          notifications?: InboxItem[];
          error?: { message?: string };
        };
        if (!response.ok) throw new Error(json.error?.message ?? "Could not load notifications.");
        if (!cancelled) setNotifications(json.notifications ?? []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load notifications.");
        }
      }
    })();

    const channel = supabase
      .channel(`notifications:${user.uid}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.uid}`,
        },
        (payload) => {
          const row = payload.new as NotificationRow;
          if (!row.id) return;
          setNotifications((current) => {
            const next = current.filter((notification) => notification.id !== row.id);
            return [toInboxItem(row), ...next].slice(0, 30);
          });
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setError("Live inbox updates are unavailable. Reload to fetch the latest notifications.");
        }
      });

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [authLoading, user, getIdToken]);

  async function markAsRead(notificationId: string) {
    setError(null);
    try {
      const token = await getIdToken();
      const response = await fetch(`/api/notifications/${encodeURIComponent(notificationId)}`, {
        method: "PATCH",
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      if (!response.ok) {
        const json = (await response.json()) as { error?: { message?: string } };
        throw new Error(json.error?.message ?? "Could not mark notification read.");
      }
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId ? { ...notification, read: true } : notification
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark notification read.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Bell className="h-6 w-6 text-amber-700" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-slate-900">Notification Inbox</h1>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}

      {!user && !authLoading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          Personal notifications are unavailable in read-only demo mode. The homepage walkthrough
          explains the in-app alert flow.
        </p>
      ) : notifications.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          Your real-time notification inbox is empty. Alerts appear automatically through Supabase
          Realtime when matches or claim updates occur.
        </p>
      ) : (
        <ul className="space-y-3" aria-live="polite">
          {notifications.map((notification) => (
            <li
              key={notification.id}
              className={`rounded-2xl border p-4 shadow-sm ${
                notification.read ? "border-slate-200 bg-white" : "border-amber-300 bg-amber-50/40"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    {notification.type}
                  </span>
                  <h2 className="mt-1 text-base font-bold text-slate-900">{notification.title}</h2>
                  <p className="mt-0.5 text-sm text-slate-700">{notification.body}</p>
                </div>
                {!notification.read && (
                  <button
                    type="button"
                    onClick={() => void markAsRead(notification.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark read</span>
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
                <span>{new Date(notification.createdAt).toLocaleString()}</span>
                {notification.claimId && (
                  <Link
                    href={`/claims/${notification.claimId}`}
                    className="font-semibold text-amber-800 underline"
                  >
                    Open Claim
                  </Link>
                )}
                {notification.itemId && (
                  <Link
                    href={`/items/${notification.itemId}`}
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
