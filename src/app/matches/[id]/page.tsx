"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  FileSearch,
  Clock,
} from "lucide-react";
import type { DetectiveCaseFile } from "@/domain/caseFile";
import { useAuth } from "@/components/AuthProvider";

export default function MatchCaseFilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, getIdToken, loading: authLoading } = useAuth();
  const [caseFile, setCaseFile] = useState<DetectiveCaseFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    async function load() {
      const token = await getIdToken();
      if (cancelled || !token) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/matches/${encodeURIComponent(id)}/case-file`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = (await res.json()) as {
          caseFile?: DetectiveCaseFile;
          error?: { message: string };
        };
        if (!res.ok || !json.caseFile) {
          throw new Error(json.error?.message || "Failed to load Detective Case File.");
        }
        if (!cancelled) setCaseFile(json.caseFile);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load case file.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id, user, authLoading, getIdToken]);

  if (authLoading || loading) {
    return (
      <p aria-live="polite" className="text-sm text-slate-700">
        Assembling Detective Case File…
      </p>
    );
  }

  if (!user) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
        Live case files are unavailable in read-only demo mode. Review the illustrative case
        walkthrough on the homepage.
      </section>
    );
  }

  if (error || !caseFile) {
    return (
      <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h1 className="text-xl font-bold text-red-900">Unable to load Case File</h1>
        <p className="mt-1 text-sm text-red-800">{error ?? "Case file unavailable."}</p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Case Board
        </Link>
      </section>
    );
  }

  const scoreRows = [
    { label: "Semantic", val: caseFile.scores.semantic, w: caseFile.scores.weightsUsed.semantic },
    { label: "Visual", val: caseFile.scores.visual, w: caseFile.scores.weightsUsed.visual },
    { label: "Location", val: caseFile.scores.location, w: caseFile.scores.weightsUsed.location },
    { label: "Time", val: caseFile.scores.time, w: caseFile.scores.weightsUsed.time },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/items/${caseFile.lostSummary.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Item</span>
        </Link>
        <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
          Status: {caseFile.status} · {Math.round(caseFile.scores.total * 100)}% Total Score
        </span>
      </div>

      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSearch className="h-6 w-6 text-amber-700" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-slate-900">Detective Case File</h1>
          </div>
          {caseFile.claimId && (
            <Link
              href={`/claims/${caseFile.claimId}`}
              className="rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-800"
            >
              Open Verification &amp; Handover
            </Link>
          )}
        </div>
        <p className="mt-2 text-sm text-slate-700">
          Deterministic dossier built strictly from stored match scores, public attributes, and
          system timelines. Hidden verification clues remain sealed on the server.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-4 text-sm">
            <h2 className="font-bold text-slate-900">Lost Report: {caseFile.lostSummary.title}</h2>
            <p className="mt-1 text-slate-700">{caseFile.lostSummary.publicSummary}</p>
            <p className="mt-2 text-xs text-slate-600">
              Location: {caseFile.lostSummary.locationLabel}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 text-sm">
            <h2 className="font-bold text-slate-900">
              Found Candidate: {caseFile.foundSummary.title}
            </h2>
            <p className="mt-1 text-slate-700">{caseFile.foundSummary.publicSummary}</p>
            <p className="mt-2 text-xs text-slate-600">
              Location: {caseFile.foundSummary.locationLabel}
            </p>
          </div>
        </div>
      </header>

      <section
        aria-labelledby="score-breakdown-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2 id="score-breakdown-heading" className="text-lg font-bold text-slate-900">
          Score Breakdown
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          {scoreRows.map((r) => (
            <div key={r.label} className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-600">
                {r.label} ({Math.round(r.w * 100)}%)
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {r.val === null ? "N/A" : `${Math.round(r.val * 100)}%`}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="evidence-heading" className="grid gap-4 md:grid-cols-3">
        <h2 id="evidence-heading" className="sr-only">
          Case Evidence Analysis
        </h2>
        <article className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-emerald-950">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Evidence For ({caseFile.evidenceFor.length})</span>
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-emerald-950">
            {caseFile.evidenceFor.length === 0 ? (
              <li>No strong supporting signals recorded.</li>
            ) : (
              caseFile.evidenceFor.map((item) => <li key={item}>{item}</li>)
            )}
          </ul>
        </article>

        <article className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Evidence Against ({caseFile.evidenceAgainst.length})</span>
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-amber-950">
            {caseFile.evidenceAgainst.length === 0 ? (
              <li>No conflicting public attributes detected.</li>
            ) : (
              caseFile.evidenceAgainst.map((item) => <li key={item}>{item}</li>)
            )}
          </ul>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>Missing Clues ({caseFile.missingClues.length})</span>
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-slate-700">
            {caseFile.missingClues.length === 0 ? (
              <li>All public attributes and verification checks accounted for.</li>
            ) : (
              caseFile.missingClues.map((item) => <li key={item}>{item}</li>)
            )}
          </ul>
        </article>
      </section>

      <section
        aria-labelledby="case-timeline-heading"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h2
          id="case-timeline-heading"
          className="flex items-center gap-2 text-lg font-bold text-slate-900"
        >
          <Clock className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <span>Case Timeline</span>
        </h2>
        <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
          {caseFile.timeline.map((entry, idx) => (
            <li key={`${entry.label}-${idx}`} className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">
                  {entry.actor}
                </span>
                <span className="font-bold text-slate-900">{entry.label}</span>
                <span className="text-slate-500">{new Date(entry.timestamp).toLocaleString()}</span>
              </div>
              <p className="text-sm text-slate-700">{entry.detail}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
