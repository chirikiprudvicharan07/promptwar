import { MATCHING_CONFIG } from "@/config/matching";
import { clamp01 } from "./scoring";
import type { PublicItemView } from "./schemas";
import type { StoredMatch } from "@/repositories/matchRepo";

export type ClarifyingAttributeKey = "colour" | "brand" | "location" | "timeframe";

export interface BestQuestionCandidate {
  matchId: string;
  totalScore: number;
  candidateItem: PublicItemView;
}

export interface SelectedClarifyingQuestion {
  shouldAsk: boolean;
  attributeKey: ClarifyingAttributeKey | null;
  prompt: string | null;
  reason: string;
}

export interface RerankDelta {
  matchId: string;
  beforeScore: number;
  afterScore: number;
  delta: number;
}

export function shouldTriggerClarifyingQuestion(matches: readonly StoredMatch[]): boolean {
  if (matches.length === 0) return false;
  const sorted = [...matches].sort((a, b) => b.scores.total - a.scores.total);
  const top = sorted[0]!;
  const second = sorted[1];

  const isMediumConfidence =
    top.scores.total >= MATCHING_CONFIG.pipeline.minTotalScoreToPersist &&
    top.scores.total < MATCHING_CONFIG.pipeline.highConfidenceThreshold;

  const scoresAreClose = Boolean(second && top.scores.total - second.scores.total <= 0.12);
  return isMediumConfidence || scoresAreClose;
}

function normalizeToken(val: string | null | undefined): string {
  return (val ?? "").trim().toLowerCase();
}

function isReservedForVerification(
  attributeKey: ClarifyingAttributeKey,
  candidateValues: string[],
  reservedSensitiveTerms: readonly string[]
): boolean {
  if (reservedSensitiveTerms.length === 0) return false;
  const reservedLower = reservedSensitiveTerms.map((t) => t.toLowerCase());
  // Never ask about an attribute whose candidate value or key directly overlaps reserved verification clues
  if (reservedLower.some((t) => t.includes(attributeKey))) {
    return true;
  }
  return candidateValues.some((val) => {
    const v = val.toLowerCase();
    return v.length > 0 && reservedLower.some((r) => r.includes(v) && v.length >= 4);
  });
}

function formatQuestionForAttribute(key: ClarifyingAttributeKey): string {
  switch (key) {
    case "colour":
      return "Detective Question: What is the primary colour of your item?";
    case "brand":
      return "Detective Question: What brand or manufacturer is printed on your item?";
    case "location":
      return "Detective Question: Which specific landmark or building were you closest to?";
    case "timeframe":
      return "Detective Question: Roughly what date or time window was the item last seen?";
  }
}

/**
 * Selects the single non-sensitive public attribute that best separates ambiguous candidates.
 * Explicitly excludes attributes overlapping hidden verification clues.
 */
export function selectBestSeparatingQuestion(params: {
  matches: readonly StoredMatch[];
  candidatesById: ReadonlyMap<string, PublicItemView>;
  reservedSensitiveTerms?: readonly string[];
}): SelectedClarifyingQuestion {
  const { matches, candidatesById, reservedSensitiveTerms = [] } = params;

  if (!shouldTriggerClarifyingQuestion(matches)) {
    return {
      shouldAsk: false,
      attributeKey: null,
      prompt: null,
      reason: "Top match is already high confidence with clear separation.",
    };
  }

  const candidateItems = matches
    .map((m) => candidatesById.get(m.foundItemId) ?? candidatesById.get(m.lostItemId))
    .filter((item): item is PublicItemView => Boolean(item));

  if (candidateItems.length === 0) {
    return {
      shouldAsk: false,
      attributeKey: null,
      prompt: null,
      reason: "No candidate details available.",
    };
  }

  const attributes: Array<{
    key: ClarifyingAttributeKey;
    extract: (item: PublicItemView) => string;
  }> = [
    { key: "colour", extract: (i) => normalizeToken(i.publicAttributes.colour) },
    { key: "brand", extract: (i) => normalizeToken(i.publicAttributes.brand) },
    { key: "location", extract: (i) => normalizeToken(i.location.label) },
    { key: "timeframe", extract: (i) => i.occurredAt.slice(0, 10) },
  ];

  let bestKey: ClarifyingAttributeKey | null = null;
  let bestDistinctScore = -1;

  for (const attr of attributes) {
    const values = candidateItems.map(attr.extract).filter((v) => v.length > 0);
    if (values.length === 0) continue;
    if (isReservedForVerification(attr.key, values, reservedSensitiveTerms)) continue;

    const distinctCount = new Set(values).size;
    // Prefer attributes that actually split candidates (distinctCount > 1),
    // or fill missing brand/colour info for a single medium-confidence candidate.
    const score =
      candidateItems.length > 1
        ? distinctCount > 1
          ? distinctCount * 10 + values.length
          : 0
        : values.length;

    if (score > bestDistinctScore) {
      bestDistinctScore = score;
      bestKey = attr.key;
    }
  }

  if (!bestKey || bestDistinctScore <= 0) {
    return {
      shouldAsk: false,
      attributeKey: null,
      prompt: null,
      reason: "No safe non-sensitive separating attribute available.",
    };
  }

  return {
    shouldAsk: true,
    attributeKey: bestKey,
    prompt: formatQuestionForAttribute(bestKey),
    reason: `Candidates vary most clearly on ${bestKey}, and this attribute is safe to ask before verification.`,
  };
}

function getPublicValue(item: PublicItemView, key: ClarifyingAttributeKey): string {
  switch (key) {
    case "colour":
      return normalizeToken(item.publicAttributes.colour);
    case "brand":
      return normalizeToken(item.publicAttributes.brand);
    case "location":
      return normalizeToken(item.location.label);
    case "timeframe":
      return item.occurredAt.slice(0, 10);
  }
}

/**
 * Deterministically re-ranks matches after the user answers the Detective's best question
 * and records exact confidence deltas.
 */
export function rerankMatchesByAnswer(params: {
  matches: readonly StoredMatch[];
  candidatesById: ReadonlyMap<string, PublicItemView>;
  attributeKey: ClarifyingAttributeKey;
  answer: string;
}): { reranked: StoredMatch[]; deltas: RerankDelta[] } {
  const answerNorm = normalizeToken(params.answer);
  const answerTokens = answerNorm.split(/\s+/).filter((t) => t.length >= 2);

  const deltas: RerankDelta[] = [];
  const reranked = params.matches.map((match) => {
    const candidate =
      params.candidatesById.get(match.foundItemId) ?? params.candidatesById.get(match.lostItemId);

    const beforeScore = match.scores.total;
    if (!candidate || answerTokens.length === 0) {
      deltas.push({ matchId: match.id, beforeScore, afterScore: beforeScore, delta: 0 });
      return match;
    }

    const candidateVal = getPublicValue(candidate, params.attributeKey);
    let adjustment = 0;

    if (candidateVal.length > 0) {
      const matched = answerTokens.some(
        (tok) => candidateVal.includes(tok) || tok.includes(candidateVal)
      );
      adjustment = matched ? 0.12 : -0.14;
    }

    const afterScore = Number(clamp01(beforeScore + adjustment).toFixed(4));
    const delta = Number((afterScore - beforeScore).toFixed(4));
    deltas.push({ matchId: match.id, beforeScore, afterScore, delta });

    const note =
      adjustment > 0
        ? `Confirmed ${params.attributeKey} clue ("${params.answer.trim()}")`
        : adjustment < 0
          ? `Clarification on ${params.attributeKey} ("${params.answer.trim()}") reduced fit`
          : null;

    return {
      ...match,
      scores: {
        ...match.scores,
        total: afterScore,
      },
      attributeOverlap:
        adjustment > 0 && note
          ? Array.from(new Set([...match.attributeOverlap, note]))
          : match.attributeOverlap,
      attributeConflicts:
        adjustment < 0 && note
          ? Array.from(new Set([...match.attributeConflicts, note]))
          : match.attributeConflicts,
    };
  });

  reranked.sort((a, b) => b.scores.total - a.scores.total);
  return { reranked, deltas };
}
