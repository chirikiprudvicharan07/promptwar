"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Lock, MapPin, Calendar, Tag, RefreshCw } from "lucide-react";
import type { PublicItemView } from "@/domain/schemas";
import type { SelectedClarifyingQuestion } from "@/domain/bestQuestion";
import type { StoredMatch } from "@/repositories/matchRepo";
import { useAuth } from "@/components/AuthProvider";
import { BestQuestionCard } from "@/components/BestQuestionCard";
import { MatchCard } from "@/components/MatchCard";

export default function ItemDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, getIdToken, loading: authLoading } = useAuth();
  const [item, setItem] = useState<PublicItemView | null>(null);
  const [matches, setMatches] = useState<StoredMatch[]>([]);
  const [clarifyQuestion, setClarifyQuestion] = useState<SelectedClarifyingQuestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [claimingMatchId, setClaimingMatchId] = useState<string | null>(null);

  const loadItemAndMatches = useCallback(async () => {
    const token = await getIdToken();
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    const [itemRes, matchesRes, clarifyRes] = await Promise.all([
      fetch(`/api/items/${encodeURIComponent(id)}`, { headers }),
      fetch(`/api/items/${encodeURIComponent(id)}/matches`, { headers }),
      fetch(`/api/items/${encodeURIComponent(id)}/clarify`, { headers }),
    ]);

    const itemJson = (await itemRes.json()) as {
      item?: PublicItemView;
      error?: { message: string };
    };
    if (!itemRes.ok || !itemJson.item) {
      throw new Error(itemJson.error?.message || "Could not load item.");
    }
    setItem(itemJson.item);

    if (matchesRes.ok) {
      const matchesJson = (await matchesRes.json()) as { matches?: StoredMatch[] };
      setMatches(matchesJson.matches ?? []);
    }
    if (clarifyRes.ok) {
      const clarifyJson = (await clarifyRes.json()) as {
        question?: SelectedClarifyingQuestion;
      };
      setClarifyQuestion(clarifyJson.question ?? null);
    }
  }, [id, getIdToken]);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    async function run() {
      const token = await getIdToken();
      if (cancelled || !token) return;
      setLoading(true);
      setError(null);
      try {
        await loadItemAndMatches();
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load item.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, getIdToken, loadItemAndMatches]);

  async function handleRerunMatching() {
    setMatchingBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/items/${encodeURIComponent(id)}/matches`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = (await res.json()) as {
        matches?: StoredMatch[];
        error?: { message: string };
      };
      if (!res.ok) {
        throw new Error(json.error?.message || "Failed to rerun matching.");
      }
      setMatches(json.matches ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rerun matching.");
    } finally {
      setMatchingBusy(false);
    }
  }

  async function handleClaimMatch(matchId: string) {
    setClaimingMatchId(matchId);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/claims", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          matchId,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const json = (await res.json()) as {
        claim?: { id: string };
        error?: { message: string };
      };
      if (!res.ok || !json.claim) {
        throw new Error(json.error?.message || "Failed to start claim.");
      }
      router.push(`/claims/${json.claim.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start claim.");
      setClaimingMatchId(null);
    }
  }

  if (authLoading || loading) {
    return (
      <p aria-live="polite" className="text-sm text-slate-700">
        Loading case record…
      </p>
    );
  }

  if (!user) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-bold text-slate-900">Live item view unavailable</h1>
        <p className="mt-2 text-sm text-slate-700">
          Protected item records are not available in read-only demo mode. Review the homepage
          walkthrough to explore the sample matching and verification flow.
        </p>
      </section>
    );
  }

  if (error && !item) {
    return (
      <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h1 className="text-xl font-bold text-red-900">Unable to open item</h1>
        <p className="mt-1 text-sm text-red-800">{error}</p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-red-900 underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Case Board
        </Link>
      </section>
    );
  }

  if (!item) return null;

  const isOwner = item.ownerId === user.uid;

  return (
    <div className="space-y-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to Case Board</span>
      </Link>

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-900 px-3 py-0.5 text-xs font-semibold text-white">
                {item.type}
              </span>
              <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-semibold text-amber-900">
                {item.status}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                {item.category}
              </span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900">{item.title}</h1>
          </div>

          {isOwner && (
            <button
              type="button"
              disabled={matchingBusy}
              onClick={() => void handleRerunMatching()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100 disabled:bg-slate-200"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${matchingBusy ? "animate-spin motion-reduce:animate-none" : ""}`}
                aria-hidden="true"
              />
              <span>{matchingBusy ? "Matching…" : "Re-run Staged Matching"}</span>
            </button>
          )}
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Public AI Summary</h2>
              <p className="mt-1 text-sm text-slate-700">{item.publicAttributes.publicSummary}</p>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div>
                <dt className="text-xs font-semibold text-slate-600">Brand</dt>
                <dd className="font-medium text-slate-900">
                  {item.publicAttributes.brand ?? "Unspecified"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-slate-600">Colour</dt>
                <dd className="font-medium text-slate-900">
                  {item.publicAttributes.colour ?? "Unspecified"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="flex items-center gap-1 text-xs font-semibold text-slate-600">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Location
                </dt>
                <dd className="font-medium text-slate-900">
                  {item.location.label} ({item.location.lat.toFixed(4)},{" "}
                  {item.location.lng.toFixed(4)})
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="flex items-center gap-1 text-xs font-semibold text-slate-600">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" /> Occurred At
                </dt>
                <dd className="font-medium text-slate-900">
                  {new Date(item.occurredAt).toLocaleString()}
                </dd>
              </div>
            </dl>
          </div>

          <div>
            {item.photo?.signedUrl ? (
              <figure className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.photo.signedUrl}
                  alt={item.photo.altText}
                  className="max-h-72 w-full rounded-xl border border-slate-200 object-cover"
                />
                <figcaption className="text-xs text-slate-600">{item.photo.altText}</figcaption>
              </figure>
            ) : item.photo?.hasPhoto ? (
              <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <Lock className="h-6 w-6 text-slate-700" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-900">Found-item photo protected</p>
                <p className="text-xs text-slate-600">
                  Full found-item photos and hidden distinguishing marks are withheld until
                  ownership verification succeeds.
                </p>
              </div>
            ) : (
              <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
                No photo uploaded for this lost report.
              </div>
            )}
          </div>
        </div>
      </article>

      <section aria-labelledby="matches-heading" className="space-y-4">
        <h2 id="matches-heading" className="text-xl font-bold text-slate-900">
          Candidate Matches ({matches.length})
        </h2>
        {isOwner && clarifyQuestion?.shouldAsk && (
          <BestQuestionCard
            itemId={item.id}
            question={clarifyQuestion}
            getIdToken={getIdToken}
            onReranked={(reranked) => setMatches(reranked)}
          />
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
            {error}
          </p>
        )}
        {matches.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            No matching candidates above threshold yet. Matching runs automatically whenever a new
            matching report arrives.
          </p>
        ) : (
          <div className="space-y-4">
            {matches.map((match) => (
              <MatchCard
                key={match.id}
                match={match}
                canClaim={match.lostOwnerId === user.uid}
                claiming={claimingMatchId === match.id}
                onClaim={(matchId) => void handleClaimMatch(matchId)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
