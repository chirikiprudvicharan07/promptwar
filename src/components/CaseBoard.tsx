"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MapPin, ArrowRight } from "lucide-react";
import type { ItemType, PublicItemView } from "@/domain/schemas";
import { useAuth } from "./AuthProvider";

export function CaseBoard() {
  const { user, getIdToken, loading: authLoading, demoRoleSwitchEnabled } = useAuth();
  const [items, setItems] = useState<PublicItemView[]>([]);
  const [typeFilter, setTypeFilter] = useState<"ALL" | ItemType>("ALL");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchItems = useCallback(
    async (cursor?: string) => {
      if (!user) return;
      const token = await getIdToken();
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ limit: "6" });
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        if (cursor) params.set("cursor", cursor);

        const res = await fetch(`/api/items?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = (await res.json()) as {
          items?: PublicItemView[];
          nextCursor?: string | null;
          error?: { message: string };
        };
        if (!res.ok || !data.items) {
          throw new Error(data.error?.message || "Failed to load reported items.");
        }
        setItems((prev) => (cursor ? [...prev, ...data.items!] : data.items!));
        setNextCursor(data.nextCursor ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load items.");
      } finally {
        setLoading(false);
      }
    },
    [user, getIdToken, typeFilter]
  );

  async function adoptDemoCases() {
    setSeeding(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/demo/adopt", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message || "Failed to load demo cases.");
      await fetchItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo cases.");
    } finally {
      setSeeding(false);
    }
  }

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    async function loadInitial() {
      const token = await getIdToken();
      if (cancelled) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ limit: "6" });
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        const res = await fetch(`/api/items?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = (await res.json()) as {
          items?: PublicItemView[];
          nextCursor?: string | null;
          error?: { message: string };
        };
        if (!res.ok || !data.items) {
          throw new Error(data.error?.message || "Failed to load reported items.");
        }
        if (!cancelled) {
          setItems(data.items);
          setNextCursor(data.nextCursor ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load items.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, getIdToken, typeFilter]);

  if (authLoading) {
    return null;
  }

  if (!user) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
        Live case records are unavailable in this read-only demo. Use the sample personas and
        walkthrough above to explore the Owner, Finder, and Reviewer flows.
      </section>
    );
  }

  return (
    <section aria-labelledby="case-board-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="case-board-heading" className="text-xl font-bold text-slate-900">
          Active Case Board
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {demoRoleSwitchEnabled && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => void adoptDemoCases()}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:bg-slate-200"
            >
              {seeding ? "Loading Demo Cases…" : "Load Sample Judge Cases"}
            </button>
          )}
          <label htmlFor="case-type-filter" className="text-xs font-semibold text-slate-700">
            Filter
          </label>
          <select
            id="case-type-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as "ALL" | ItemType)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
          >
            <option value="ALL">All Reports</option>
            <option value="LOST">Lost Items</option>
            <option value="FOUND">Found Items</option>
          </select>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}

      {items.length === 0 && !loading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          No items reported yet. Create your first Lost or Found report to begin matching.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {item.type}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    {item.status}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                <p className="line-clamp-2 text-sm text-slate-700">
                  {item.publicAttributes.publicSummary}
                </p>
                <p className="flex items-center gap-1 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.location.label}</span>
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100">
                <Link
                  href={`/items/${item.id}`}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800 hover:text-amber-900"
                >
                  <span>Inspect Case</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchItems(nextCursor)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
          >
            {loading ? "Loading…" : "Load more items"}
          </button>
        </div>
      )}
    </section>
  );
}
