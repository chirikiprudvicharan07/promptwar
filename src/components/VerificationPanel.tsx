"use client";

import React, { useState } from "react";
import { ShieldCheck, Lock, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { MATCHING_CONFIG } from "@/config/matching";
import type { StoredClaim } from "@/repositories/claimRepo";

interface VerificationPanelProps {
  claim: StoredClaim;
  isClaimant: boolean;
  foundPhotoUrl: string | null;
  onSubmitAnswers: (answers: Array<{ questionId: string; answer: string }>) => Promise<void>;
}

export function VerificationPanel({
  claim,
  isClaimant,
  foundPhotoUrl,
  onSubmitAnswers,
}: VerificationPanelProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxAttempts = MATCHING_CONFIG.verification.maxAttempts;
  const isVerified =
    claim.status === "VERIFIED" ||
    claim.status === "HANDOVER_SCHEDULED" ||
    claim.status === "RECOVERED";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload = claim.questions.map((q) => ({
      questionId: q.id,
      answer: (answers[q.id] ?? "").trim(),
    }));

    if (payload.some((p) => p.answer.length === 0)) {
      setError("Please answer all ownership verification questions.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitAnswers(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to verify answers.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="verification-panel-heading"
      className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <h2 id="verification-panel-heading" className="text-lg font-bold text-slate-900">
            Ownership Verification
          </h2>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
          Attempts: {claim.attemptsUsed} / {maxAttempts}
        </span>
      </div>

      {isVerified && (
        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Ownership Verified! Full found-item photo is now unlocked.</span>
          </p>
          {foundPhotoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={foundPhotoUrl}
              alt="Verified found item photo"
              className="max-h-64 rounded-lg border border-emerald-300 object-cover"
            />
          )}
        </div>
      )}

      {claim.status === "NEEDS_REVIEW" && (
        <div
          role="status"
          className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="flex items-start gap-2">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {claim.fraudFlags && claim.fraudFlags.length > 0
                ? "Fraud Shield flagged this claim for human review (accounts are never auto-banned)."
                : "Verification confidence was uncertain. This claim has been routed to the finder / reviewer in the Review Queue."}
            </span>
          </p>
          {claim.fraudFlags && claim.fraudFlags.length > 0 && (
            <ul className="list-disc pl-8 text-xs">
              {claim.fraudFlags.map((f) => (
                <li key={f.code}>{f.reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {claim.status === "REJECTED" && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Verification was rejected after reaching the attempt limit or human review.</span>
        </div>
      )}

      {!isVerified && isClaimant && (
        <p className="flex items-center gap-1.5 text-xs text-slate-600">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            Expected answers and private found-item photos stay locked on the server during
            verification.
          </span>
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {claim.status === "VERIFYING" && isClaimant ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {claim.questions.map((q, idx) => (
            <div key={q.id}>
              <label
                htmlFor={`question-${q.id}`}
                className="block text-sm font-semibold text-slate-900"
              >
                Question {idx + 1}: {q.prompt}
              </label>
              {q.hint && (
                <p id={`hint-${q.id}`} className="mt-0.5 text-xs text-slate-600">
                  Hint: {q.hint}
                </p>
              )}
              <input
                id={`question-${q.id}`}
                aria-describedby={q.hint ? `hint-${q.id}` : undefined}
                type="text"
                required
                value={answers[q.id] ?? ""}
                onChange={(e) =>
                  setAnswers((prev) => ({
                    ...prev,
                    [q.id]: e.target.value,
                  }))
                }
                placeholder="Enter your answer…"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              />
            </div>
          ))}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:bg-slate-400"
          >
            {submitting ? "Evaluating on server…" : "Submit Verification Answers"}
          </button>
        </form>
      ) : (
        <ul className="space-y-2 text-sm text-slate-700">
          {claim.questions.map((q, idx) => (
            <li key={q.id} className="rounded-lg bg-slate-50 px-3 py-2">
              <span className="font-semibold">Q{idx + 1}:</span> {q.prompt}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
