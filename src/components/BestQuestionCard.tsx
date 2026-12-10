"use client";

import React, { useState } from "react";
import { Sparkles, TrendingUp } from "lucide-react";
import type { RerankDelta, SelectedClarifyingQuestion } from "@/domain/bestQuestion";
import type { StoredMatch } from "@/repositories/matchRepo";

interface BestQuestionCardProps {
  itemId: string;
  question: SelectedClarifyingQuestion;
  getIdToken: () => Promise<string | null>;
  onReranked: (matches: StoredMatch[], deltas: RerankDelta[]) => void;
}

export function BestQuestionCard({
  itemId,
  question,
  getIdToken,
  onReranked,
}: BestQuestionCardProps) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [deltas, setDeltas] = useState<RerankDelta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!question.shouldAsk || !question.attributeKey || !question.prompt) {
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!answer.trim() || !question.attributeKey) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/items/${encodeURIComponent(itemId)}/clarify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          attributeKey: question.attributeKey,
          answer: answer.trim(),
        }),
      });
      const json = (await res.json()) as {
        matches?: StoredMatch[];
        deltas?: RerankDelta[];
        error?: { message: string };
      };
      if (!res.ok || !json.matches || !json.deltas) {
        throw new Error(json.error?.message || "Failed to re-rank matches.");
      }
      setDeltas(json.deltas);
      onReranked(json.matches, json.deltas);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="best-question-heading"
      className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-sm"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 text-amber-800" aria-hidden="true" />
        <h3 id="best-question-heading" className="text-base font-bold text-slate-900">
          {question.prompt}
        </h3>
      </div>
      <p className="text-xs text-slate-700">{question.reason}</p>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-900">
          {error}
        </p>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-wrap gap-2">
        <label htmlFor="clarify-answer-input" className="sr-only">
          Your clarifying answer
        </label>
        <input
          id="clarify-answer-input"
          type="text"
          required
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Type your answer to narrow down candidates…"
          className="min-w-60 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400"
        >
          {busy ? "Re-ranking…" : "Narrow Down & Re-rank"}
        </button>
      </form>

      {deltas && deltas.length > 0 && (
        <div
          aria-live="polite"
          className="space-y-1 rounded-lg bg-white p-3 text-xs text-slate-800"
        >
          <p className="flex items-center gap-1 font-bold text-slate-900">
            <TrendingUp className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            <span>Confidence Updated After Clarification:</span>
          </p>
          <ul className="space-y-0.5">
            {deltas.map((d) => {
              const sign = d.delta >= 0 ? "+" : "";
              return (
                <li key={d.matchId}>
                  Match <code>{d.matchId.slice(0, 12)}</code>: {Math.round(d.beforeScore * 100)}% →{" "}
                  <strong>{Math.round(d.afterScore * 100)}%</strong> ({sign}
                  {Math.round(d.delta * 100)}%)
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
