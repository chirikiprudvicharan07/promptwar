import { describe, expect, it } from "vitest";
import {
  rerankMatchesByAnswer,
  selectBestSeparatingQuestion,
  shouldTriggerClarifyingQuestion,
} from "@/domain/bestQuestion";
import type { PublicItemView } from "@/domain/schemas";
import type { StoredMatch } from "@/repositories/matchRepo";

function makeCandidate(
  id: string,
  brand: string | null,
  colour: string | null,
  label: string
): PublicItemView {
  return {
    id,
    ownerId: "finder-1",
    type: "FOUND",
    status: "MATCH_FOUND",
    category: "ELECTRONICS",
    title: `Candidate ${id}`,
    description: "Found item",
    occurredAt: "2026-12-09T12:00:00Z",
    location: { lat: 37.78, lng: -122.4, label },
    photo: null,
    publicAttributes: {
      category: "ELECTRONICS",
      brand,
      colour,
      publicSummary: "Found electronics",
    },
    createdAt: "2026-12-09T12:05:00Z",
    updatedAt: "2026-12-09T12:05:00Z",
  };
}

function makeMatch(id: string, foundItemId: string, total: number): StoredMatch {
  return {
    id,
    lostItemId: "lost-1",
    foundItemId,
    lostOwnerId: "loser-1",
    foundOwnerId: "finder-1",
    scores: {
      semantic: total,
      visual: null,
      location: 0.8,
      time: 0.8,
      total,
      weightsUsed: { semantic: 0.5, visual: 0, location: 0.2857, time: 0.2143 },
    },
    attributeOverlap: [],
    attributeConflicts: [],
    explanation: "Match",
    distanceKm: 0.5,
    deltaHours: 2,
    status: "OPEN",
    createdAt: "2026-12-09T12:10:00Z",
    updatedAt: "2026-12-09T12:10:00Z",
  };
}

describe("Detective best separating question and re-ranking", () => {
  it("triggers on close candidates or medium confidence and skips high-confidence clear winner", () => {
    const closeMatches = [makeMatch("m1", "f1", 0.82), makeMatch("m2", "f2", 0.78)];
    expect(shouldTriggerClarifyingQuestion(closeMatches)).toBe(true);

    const clearMatches = [makeMatch("m1", "f1", 0.92), makeMatch("m2", "f2", 0.55)];
    expect(shouldTriggerClarifyingQuestion(clearMatches)).toBe(false);
  });

  it("picks the separating public attribute and never reveals reserved verification attributes", () => {
    const matches = [makeMatch("m1", "f1", 0.72), makeMatch("m2", "f2", 0.69)];
    const candidatesById = new Map<string, PublicItemView>([
      ["f1", makeCandidate("f1", "Sony", "Silver", "Civic Library")],
      ["f2", makeCandidate("f2", "Sony", "Matte Black", "Civic Library")],
    ]);

    const res = selectBestSeparatingQuestion({
      matches,
      candidatesById,
      reservedSensitiveTerms: ["Scratch on earcup", "Serial #8812"],
    });
    expect(res.shouldAsk).toBe(true);
    expect(res.attributeKey).toBe("colour");

    // If colour happens to be reserved for ownership verification, fall back safely
    const fallback = selectBestSeparatingQuestion({
      matches,
      candidatesById,
      reservedSensitiveTerms: ["colour", "Silver"],
    });
    expect(fallback.attributeKey).not.toBe("colour");
  });

  it("re-ranks candidates deterministically after user answer and reports confidence deltas", () => {
    const matches = [makeMatch("m1", "f1", 0.68), makeMatch("m2", "f2", 0.7)];
    const candidatesById = new Map<string, PublicItemView>([
      ["f1", makeCandidate("f1", "Sony", "Silver", "Civic Library")],
      ["f2", makeCandidate("f2", "Sony", "Matte Black", "Civic Library")],
    ]);

    const { reranked, deltas } = rerankMatchesByAnswer({
      matches,
      candidatesById,
      attributeKey: "colour",
      answer: "Silver",
    });

    expect(reranked[0]?.id).toBe("m1");
    expect(reranked[0]?.scores.total).toBeCloseTo(0.8, 3);
    expect(reranked[1]?.scores.total).toBeCloseTo(0.56, 3);
    expect(deltas.find((d) => d.matchId === "m1")?.delta).toBeCloseTo(0.12, 3);
  });
});
