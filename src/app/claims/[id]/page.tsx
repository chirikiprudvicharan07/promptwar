"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { AgentTimeline } from "@/components/AgentTimeline";
import { HandoverPanel } from "@/components/HandoverPanel";
import { VerificationPanel } from "@/components/VerificationPanel";
import type { ClaimDetailBundle } from "@/services/verificationService";

export default function ClaimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, getIdToken, loading: authLoading } = useAuth();
  const [bundle, setBundle] = useState<ClaimDetailBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchClaim = useCallback(async () => {
    const token = await getIdToken();
    const res = await fetch(`/api/claims/${encodeURIComponent(id)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const json = (await res.json()) as ClaimDetailBundle & {
      error?: { message: string };
    };
    if (!res.ok || !json.claim) {
      throw new Error(json.error?.message || "Unable to load claim.");
    }
    setBundle(json);
  }, [id, getIdToken]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    async function load() {
      const token = await getIdToken();
      if (cancelled || !token) return;
      setLoading(true);
      try {
        await fetchClaim();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load claim.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, getIdToken, fetchClaim]);

  async function handleSubmitAnswers(answers: Array<{ questionId: string; answer: string }>) {
    const token = await getIdToken();
    const res = await fetch(`/api/claims/${encodeURIComponent(id)}/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        answers,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    const json = (await res.json()) as ClaimDetailBundle & {
      error?: { message: string };
    };
    if (!res.ok || !json.claim) {
      throw new Error(json.error?.message || "Verification submission failed.");
    }
    setBundle(json);
  }

  if (authLoading || loading) {
    return (
      <p aria-live="polite" className="text-sm text-slate-700">
        Loading recovery case…
      </p>
    );
  }

  if (!user) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold text-slate-900">Sign in required</h1>
        <p className="mt-2 text-sm text-slate-700">Sign in to view verification details.</p>
      </section>
    );
  }

  if (error || !bundle) {
    return (
      <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h1 className="text-xl font-bold text-red-900">Unable to load claim</h1>
        <p className="mt-1 text-sm text-red-800">{error ?? "Claim not found."}</p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Case Board
        </Link>
      </section>
    );
  }

  const { claim, timeline, foundPhotoUrl, claimantHandoverOtp } = bundle;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/items/${claim.lostItemId}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Item Case</span>
        </Link>
        <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
          State: {claim.status}
        </span>
      </div>

      <h1 className="text-2xl font-bold text-slate-900">Recovery Claim Workspace</h1>

      <VerificationPanel
        claim={claim}
        isClaimant={claim.claimantId === user.uid}
        foundPhotoUrl={foundPhotoUrl}
        onSubmitAnswers={handleSubmitAnswers}
      />

      <HandoverPanel
        claim={claim}
        isClaimant={claim.claimantId === user.uid}
        isFinder={claim.finderId === user.uid}
        claimantHandoverOtp={claimantHandoverOtp}
        getIdToken={getIdToken}
        onUpdated={fetchClaim}
      />

      <AgentTimeline events={timeline} />
    </div>
  );
}
