import { MATCHING_CONFIG } from "@/config/matching";

export interface MatchScoreInput {
  semanticScore: number;
  visualScore: number | null;
  distanceKm: number;
  deltaHours: number;
}

export interface MatchWeights {
  semantic: number;
  visual: number;
  location: number;
  time: number;
}

export interface MatchScoreBreakdown {
  semantic: number;
  visual: number | null;
  location: number;
  time: number;
  total: number;
  weightsUsed: MatchWeights;
}

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function computeLocationScore(distanceKm: number): number {
  const { locationFullScoreKm, locationDecayKm } = MATCHING_CONFIG.filters;
  if (distanceKm <= locationFullScoreKm) return 1;
  if (distanceKm >= locationDecayKm) return 0;
  const ratio = (distanceKm - locationFullScoreKm) / (locationDecayKm - locationFullScoreKm);
  return clamp01(1 - ratio);
}

export function computeTimeScore(deltaHours: number): number {
  const { timeDecayHours } = MATCHING_CONFIG.filters;
  if (deltaHours <= 0) return 1;
  // Smooth exponential decay: 0.5 at timeDecayHours
  return clamp01(Math.exp((-Math.LN2 * deltaHours) / timeDecayHours));
}

/**
 * Returns configured weights when visual score exists, or re-normalizes semantic,
 * location, and time weights to sum to 1.0 when no photo comparison is available.
 */
export function resolveMatchWeights(hasVisualScore: boolean): MatchWeights {
  const base = MATCHING_CONFIG.weightsWithPhoto;
  if (hasVisualScore) {
    return { ...base };
  }
  const activeSum = base.semantic + base.location + base.time;
  return {
    semantic: Number((base.semantic / activeSum).toFixed(4)),
    visual: 0,
    location: Number((base.location / activeSum).toFixed(4)),
    time: Number((base.time / activeSum).toFixed(4)),
  };
}

export function computeMatchScore(input: MatchScoreInput): MatchScoreBreakdown {
  const semantic = clamp01(input.semanticScore);
  const visual = input.visualScore === null ? null : clamp01(input.visualScore);
  const location = computeLocationScore(input.distanceKm);
  const time = computeTimeScore(input.deltaHours);
  const weightsUsed = resolveMatchWeights(visual !== null);

  const rawTotal =
    semantic * weightsUsed.semantic +
    (visual ?? 0) * weightsUsed.visual +
    location * weightsUsed.location +
    time * weightsUsed.time;

  return {
    semantic: Number(semantic.toFixed(4)),
    visual: visual === null ? null : Number(visual.toFixed(4)),
    location: Number(location.toFixed(4)),
    time: Number(time.toFixed(4)),
    total: Number(clamp01(rawTotal).toFixed(4)),
    weightsUsed,
  };
}

/**
 * Converts Firestore COSINE distance [0..2] into a normalized [0..1] semantic similarity.
 */
export function cosineDistanceToSimilarity(distance: number): number {
  return clamp01(1 - distance);
}
