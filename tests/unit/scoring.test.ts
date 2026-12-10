import { describe, expect, it } from "vitest";
import {
  computeLocationScore,
  computeMatchScore,
  computeTimeScore,
  cosineDistanceToSimilarity,
  resolveMatchWeights,
} from "@/domain/scoring";

describe("matching score calculation", () => {
  it("uses exact configured weights (0.35 / 0.30 / 0.20 / 0.15) when photo exists", () => {
    const weights = resolveMatchWeights(true);
    expect(weights).toEqual({ semantic: 0.35, visual: 0.3, location: 0.2, time: 0.15 });
  });

  it("re-normalizes weights to sum to 1.0 when no photo visual score exists", () => {
    const weights = resolveMatchWeights(false);
    expect(weights.visual).toBe(0);
    const sum = weights.semantic + weights.location + weights.time;
    expect(sum).toBeCloseTo(1, 3);
    expect(weights.semantic).toBeCloseTo(0.5, 3);
  });

  it("computes full weighted total and decays location/time scores smoothly", () => {
    expect(computeLocationScore(0.1)).toBe(1);
    expect(computeLocationScore(30)).toBe(0);
    expect(computeTimeScore(0)).toBe(1);
    expect(computeTimeScore(72)).toBeCloseTo(0.5, 2);

    const score = computeMatchScore({
      semanticScore: 0.9,
      visualScore: 0.8,
      distanceKm: 0.1,
      deltaHours: 0,
    });
    expect(score.total).toBeCloseTo(0.35 * 0.9 + 0.3 * 0.8 + 0.2 * 1 + 0.15 * 1, 3);
  });

  it("converts COSINE distance into [0..1] similarity", () => {
    expect(cosineDistanceToSimilarity(0.1)).toBeCloseTo(0.9, 3);
    expect(cosineDistanceToSimilarity(1.5)).toBe(0);
  });
});
