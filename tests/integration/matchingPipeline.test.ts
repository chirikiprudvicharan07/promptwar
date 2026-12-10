import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  findNearestVectorCandidates: vi.fn(),
  getItemById: vi.fn(),
  getItemEmbedding: vi.fn(),
  updateItemStatus: vi.fn(),
  downloadImageBytes: vi.fn(),
  compareItemsWithGemini: vi.fn(),
  upsertMatch: vi.fn(),
  listMatchesForItem: vi.fn(),
}));

vi.mock("@/repositories/supabaseClients", () => ({
  getSupabaseAdminClient: () => ({
    auth: {
      getUser: async (token: string) => {
        const user = await mocks.verifyIdToken(token);
        return {
          data: {
            user: user ? { id: user.uid, user_metadata: { full_name: user.name } } : null,
          },
          error: null,
        };
      },
    },
  }),
}));

vi.mock("@/repositories/itemRepo", async () => {
  const actual =
    await vi.importActual<typeof import("@/repositories/itemRepo")>("@/repositories/itemRepo");
  return {
    ...actual,
    findNearestVectorCandidates: mocks.findNearestVectorCandidates,
    getItemById: mocks.getItemById,
    getItemEmbedding: mocks.getItemEmbedding,
    updateItemStatus: mocks.updateItemStatus,
  };
});

vi.mock("@/repositories/storageRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/storageRepo")>(
    "@/repositories/storageRepo"
  );
  return {
    ...actual,
    downloadImageBytes: mocks.downloadImageBytes,
  };
});

vi.mock("@/ai/compareItems", () => ({
  compareItemsWithGemini: mocks.compareItemsWithGemini,
}));

vi.mock("@/repositories/matchRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/matchRepo")>(
    "@/repositories/matchRepo"
  );
  return {
    ...actual,
    upsertMatch: mocks.upsertMatch,
    listMatchesForItem: mocks.listMatchesForItem,
  };
});

vi.mock("@/services/notificationService", () => ({
  sendUserNotification: vi.fn().mockResolvedValue({ id: "notif-1" }),
}));

import { runMatchingPipeline } from "@/services/matchingService";
import { POST as postRerunMatch } from "@/app/api/items/[id]/matches/route";

describe("Phase 3 staged matching pipeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("caps Gemini comparison to top 5 Stage-1 survivors and re-normalizes when photo is missing", async () => {
    const lostSource = {
      id: "lost-1",
      ownerId: "loser-1",
      type: "LOST" as const,
      status: "REPORTED" as const,
      category: "ELECTRONICS" as const,
      title: "Silver wireless headphones",
      description: "Lost at transit hub.",
      occurredAt: "2026-12-09T10:00:00Z",
      location: { lat: 37.7897, lng: -122.4014, label: "Central Transit Hub" },
      photo: null, // No photo on LOST item -> weights re-normalized
      publicAttributes: {
        category: "ELECTRONICS" as const,
        brand: "Sony",
        colour: "Silver",
        publicSummary: "Silver over-ear headphones.",
      },
      createdAt: "2026-12-09T10:05:00Z",
      updatedAt: "2026-12-09T10:05:00Z",
    };

    // 7 candidates returned by vector search: 1 invalid time, 6 valid -> only top 5 sent to Gemini!
    const candidates = Array.from({ length: 7 }, (_, i) => ({
      vectorDistance: 0.1 + i * 0.03,
      item: {
        id: `found-${i}`,
        ownerId: "finder-1",
        type: "FOUND" as const,
        status: "REPORTED" as const,
        category: "ELECTRONICS" as const,
        title: `Found headphones ${i}`,
        description: "Found near transit hub.",
        occurredAt: i === 6 ? "2026-12-08T01:00:00Z" : "2026-12-09T11:00:00Z", // candidate 6 is too early
        location: { lat: 37.7899, lng: -122.4015, label: "Transit Hub" },
        photo: {
          storagePath: `items/finder-1/f-${i}/photo.webp`,
          mimeType: "image/webp",
          altText: "Silver headphones",
          hasPhoto: true,
        },
        publicAttributes: {
          category: "ELECTRONICS" as const,
          brand: "Sony",
          colour: "Silver",
          publicSummary: "Silver over-ear headphones.",
        },
        createdAt: "2026-12-09T11:05:00Z",
        updatedAt: "2026-12-09T11:05:00Z",
      },
    }));

    mocks.findNearestVectorCandidates.mockResolvedValue(candidates);
    mocks.downloadImageBytes.mockResolvedValue(Buffer.from("webp"));
    mocks.compareItemsWithGemini.mockResolvedValue({
      visualScore: 0.85,
      attributeOverlap: ["Silver colour", "Sony brand"],
      attributeConflicts: [],
      explanation: "Strong semantic, brand, and proximity match near Central Transit Hub.",
    });
    mocks.upsertMatch.mockImplementation(async (m) => ({
      id: `${m.lostItemId}_${m.foundItemId}`,
      ...m,
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    }));

    const results = await runMatchingPipeline({
      itemId: "lost-1",
      embedding: new Array<number>(768).fill(0.05),
      sourceItem: lostSource,
    });

    expect(mocks.compareItemsWithGemini).toHaveBeenCalledTimes(5);
    expect(results).toHaveLength(5);
    expect(results[0]?.scores.visual).toBeNull();
    expect(results[0]?.scores.weightsUsed.visual).toBe(0);
    expect(mocks.updateItemStatus).toHaveBeenCalledWith("lost-1", "MATCH_FOUND");
  });

  it("POST /api/items/[id]/matches enforces item ownership", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "intruder-1", name: "Intruder" });
    mocks.getItemEmbedding.mockResolvedValue(new Array<number>(768).fill(0.1));
    mocks.getItemById.mockResolvedValue({
      id: "lost-1",
      ownerId: "actual-owner",
      type: "LOST",
      status: "REPORTED",
      category: "KEYS",
      title: "Keys",
      description: "Lost keys",
      occurredAt: "2026-12-09T10:00:00Z",
      location: { lat: 37.78, lng: -122.4, label: "Hub" },
      photo: null,
      publicAttributes: {
        category: "KEYS",
        brand: null,
        colour: null,
        publicSummary: "Set of keys.",
      },
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
    });

    const res = await postRerunMatch(
      new Request("http://localhost:3000/api/items/lost-1/matches", {
        method: "POST",
        headers: { Authorization: "Bearer token" },
      }),
      { params: Promise.resolve({ id: "lost-1" }) }
    );
    expect(res.status).toBe(403);
  });
});
