"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Check, X } from "lucide-react";
import type { StoredClaim } from "@/repositories/claimRepo";
import { useAuth } from "@/components/AuthProvider";

export default function ReviewPage() {
  const { user, getIdToken, loading: authLoading } = useAuth();
  const [claims, setClaims] = useState<StoredClaim[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadClaims = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/claims?status=NEEDS_REVIEW", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as {
        claims?: StoredClaim[];
        error?: { message: string };
      };
      if (!res.ok) throw new Error(json.error?.message || "Failed to load review queue.");
      setClaims(json.claims ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load review queue.");
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    async function run() {
      const token = await getIdToken();
      if (cancelled || !token) return;
      await loadClaims();
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, getIdToken, loadClaims]);

  async function decide(claimId: string, decision: "APPROVE" | "REJECT") {
    setBusyId(claimId);
    setError(null);
    try {
      const token = await getIdToken();
      const note = notes[claimId]?.trim() || `Reviewed by finder (${decision})`;
      const res = await fetch(`/api/claims/${encodeURIComponent(claimId)}/review`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ decision, note }),
      });
      const json = (await res.json()) as { error?: { message: string } };
      if (!res.ok) throw new Error(json.error?.message || "Failed to submit decision.");
      await loadClaims();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-6 w-6 text-amber-700" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-slate-900">Human Review Queue</h1>
      </div>
      <p className="text-sm text-slate-700">
        Claims with uncertain verification confidence (<code>NEEDS_REVIEW</code>) appear here for
        finder or reviewer confirmation.
      </p>

      {!user && !authLoading && (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
          The live review queue is unavailable in read-only demo mode. The homepage walkthrough
          shows how uncertain claims are routed for human review.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">
          {error}
        </p>
      )}

      {loading && (
        <p aria-live="polite" className="text-sm text-slate-700">
          Loading review queue…
        </p>
      )}

      {user && !loading && claims.length === 0 && (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          No claims currently awaiting human review.
        </p>
      )}

      <div className="space-y-4">
        {claims.map((claim) => (
          <article
            key={claim.id}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Claim {claim.id.slice(0, 8)}</h2>
              <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-semibold text-amber-900">
                Confidence: {claim.lastConfidenceBand ?? "MEDIUM"}
              </span>
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-slate-600">
              <span>Attempts used: {claim.attemptsUsed}</span>
              <Link href={`/claims/${claim.id}`} className="font-semibold text-amber-800 underline">
                Open Claim Workspace
              </Link>
            </div>

            {claim.fraudFlags && claim.fraudFlags.length > 0 && (
              <div
                role="note"
                className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
              >
                <p className="font-bold">
                  Fraud Shield Flags (Routed to Human Review, Never Auto-Banned):
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {claim.fraudFlags.map((flag) => (
                    <li key={flag.code}>
                      <span className="font-semibold">{flag.code}:</span> {flag.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {claim.finderId === user?.uid && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div>
                  <label
                    htmlFor={`review-note-${claim.id}`}
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Reviewer Decision Note
                  </label>
                  <input
                    id={`review-note-${claim.id}`}
                    type="text"
                    value={notes[claim.id] ?? ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))}
                    placeholder="Reason for approving or rejecting this claim…"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() => void decide(claim.id, "APPROVE")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-400"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve Ownership</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() => void decide(claim.id, "REJECT")}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:bg-slate-400"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reject Claim</span>
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
