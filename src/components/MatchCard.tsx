"use client";

import Link from "next/link";
import { CheckCircle2, AlertTriangle, Sparkles, ShieldCheck, FileSearch } from "lucide-react";
import type { StoredMatch } from "@/repositories/matchRepo";

interface MatchCardProps {
  match: StoredMatch;
  canClaim: boolean;
  claiming?: boolean;
  onClaim?: (matchId: string) => void;
}

function formatPct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

export function MatchCard({ match, canClaim, claiming = false, onClaim }: MatchCardProps) {
  const { scores } = match;
  const rows: Array<{ label: string; score: number | null; weight: number }> = [
    { label: "Semantic Similarity", score: scores.semantic, weight: scores.weightsUsed.semantic },
    { label: "Visual & Attribute Match", score: scores.visual, weight: scores.weightsUsed.visual },
    { label: "Location Proximity", score: scores.location, weight: scores.weightsUsed.location },
    { label: "Time Window", score: scores.time, weight: scores.weightsUsed.time },
  ];

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-950">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{formatPct(scores.total)} Match Confidence</span>
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              {match.distanceKm} km away · {match.deltaHours}h apart
            </span>
            {match.likelyDropZone && (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-950">
                Drop zone: {match.likelyDropZone}
              </span>
            )}
          </div>
          <h3 className="text-base font-bold text-slate-900">Why this matched</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/matches/${match.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
          >
            <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Case File</span>
          </Link>

          {canClaim && match.status === "OPEN" && onClaim && (
            <button
              type="button"
              disabled={claiming}
              onClick={() => onClaim(match.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{claiming ? "Starting Verification…" : "Claim & Verify Ownership"}</span>
            </button>
          )}
        </div>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-slate-700">{match.explanation}</p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="rounded-lg bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
              <span>
                {row.label} ({Math.round(row.weight * 100)}% weight)
              </span>
              <span>{row.score === null ? "N/A (no photo)" : formatPct(row.score)}</span>
            </div>
            <div
              className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200"
              role="progressbar"
              aria-label={row.label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={row.score === null ? 0 : Math.round(row.score * 100)}
            >
              <div
                className="h-full rounded-full bg-amber-600"
                style={{ width: row.score === null ? "0%" : `${Math.round(row.score * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {(match.attributeOverlap.length > 0 || match.attributeConflicts.length > 0) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
          {match.attributeOverlap.length > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
              <p className="flex items-center gap-1 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Matching Clues
              </p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {match.attributeOverlap.map((clue) => (
                  <li key={clue}>{clue}</li>
                ))}
              </ul>
            </div>
          )}
          {match.attributeConflicts.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950">
              <p className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Differences to Check
              </p>
              <ul className="mt-1 list-disc pl-4 space-y-0.5">
                {match.attributeConflicts.map((diff) => (
                  <li key={diff}>{diff}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
