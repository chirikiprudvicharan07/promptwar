import { describe, expect, it } from "vitest";
import { buildDetectiveCaseFile } from "@/domain/caseFile";
import type { PublicItemView } from "@/domain/schemas";
import type { StoredMatch } from "@/repositories/matchRepo";

describe("Detective Case File builder", () => {
  it("constructs evidence for, evidence against, missing clues, and timeline without hidden secrets", () => {
    const lostItem: PublicItemView = {
      id: "lost-1",
      ownerId: "loser-1",
      type: "LOST",
      status: "MATCH_FOUND",
      category: "ELECTRONICS",
      title: "Silver Headphones",
      description: "Lost at library",
      occurredAt: "2026-12-08T10:00:00Z",
      location: { lat: 37.77, lng: -122.41, label: "Civic Library" },
      photo: null,
      publicAttributes: {
        category: "ELECTRONICS",
        brand: "Sony",
        colour: "Silver",
        publicSummary: "Silver Sony headphones",
      },
      createdAt: "2026-12-08T10:15:00Z",
      updatedAt: "2026-12-08T10:15:00Z",
    };

    const foundItem: PublicItemView = {
      ...lostItem,
      id: "found-1",
      ownerId: "finder-1",
      type: "FOUND",
      occurredAt: "2026-12-09T14:00:00Z",
      publicAttributes: {
        category: "ELECTRONICS",
        brand: null,
        colour: "Matte Black",
        publicSummary: "Black headphones",
      },
    };

    const match: StoredMatch = {
      id: "lost-1_found-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      lostOwnerId: "loser-1",
      foundOwnerId: "finder-1",
      scores: {
        semantic: 0.78,
        visual: null,
        location: 0.9,
        time: 0.6,
        total: 0.77,
        weightsUsed: { semantic: 0.5, visual: 0, location: 0.2857, time: 0.2143 },
      },
      attributeOverlap: ["Over-ear form factor"],
      attributeConflicts: ["Colour differs: Silver vs Matte Black"],
      explanation: "Match summary",
      distanceKm: 0.3,
      deltaHours: 28,
      status: "OPEN",
      createdAt: "2026-12-09T14:10:00Z",
      updatedAt: "2026-12-09T14:10:00Z",
    };

    const dossier = buildDetectiveCaseFile({ match, lostItem, foundItem });

    expect(dossier.evidenceFor).toContain("Over-ear form factor");
    expect(dossier.evidenceAgainst).toContain("Colour differs: Silver vs Matte Black");
    expect(dossier.missingClues).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/No visual photo comparison score/i),
        expect.stringMatching(/Brand not confirmed/i),
        expect.stringMatching(/Ownership verification challenge not yet initiated/i),
      ])
    );
    expect(dossier.timeline.map((t) => t.label)).toEqual([
      "Item Reported Lost",
      "Candidate Item Found",
      "Staged Match Computed",
    ]);
  });
});
