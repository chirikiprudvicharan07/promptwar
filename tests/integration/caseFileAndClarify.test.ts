import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getMatchById: vi.fn(),
  getItemById: vi.fn(),
  getPrivateItemDetails: vi.fn(),
  getClaimByMatchId: vi.fn(),
  listAgentEvents: vi.fn(),
  listMatchesForItem: vi.fn(),
  upsertMatch: vi.fn(),
  getSignedReadUrl: vi.fn(),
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

vi.mock("@/repositories/matchRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/matchRepo")>(
    "@/repositories/matchRepo"
  );
  return {
    ...actual,
    getMatchById: mocks.getMatchById,
    listMatchesForItem: mocks.listMatchesForItem,
    upsertMatch: mocks.upsertMatch,
  };
});

vi.mock("@/repositories/itemRepo", async () => {
  const actual =
    await vi.importActual<typeof import("@/repositories/itemRepo")>("@/repositories/itemRepo");
  return {
    ...actual,
    getItemById: mocks.getItemById,
    getPrivateItemDetails: mocks.getPrivateItemDetails,
  };
});

vi.mock("@/repositories/claimRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/claimRepo")>(
    "@/repositories/claimRepo"
  );
  return {
    ...actual,
    getClaimByMatchId: mocks.getClaimByMatchId,
    listAgentEvents: mocks.listAgentEvents,
  };
});

vi.mock("@/repositories/storageRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/storageRepo")>(
    "@/repositories/storageRepo"
  );
  return {
    ...actual,
    getSignedReadUrl: mocks.getSignedReadUrl,
  };
});

import { GET as getCaseFile } from "@/app/api/matches/[id]/case-file/route";
import { GET as getClarify, POST as postClarify } from "@/app/api/items/[id]/clarify/route";

describe("Phase 8 Detective Case File and Best Question API integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/matches/[id]/case-file enforces participation and redacts private clues", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "outsider-1", name: "Outsider" });
    mocks.getMatchById.mockResolvedValue({
      id: "lost-1_found-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      lostOwnerId: "loser-1",
      foundOwnerId: "finder-1",
      scores: {
        semantic: 0.9,
        visual: null,
        location: 1,
        time: 0.9,
        total: 0.92,
        weightsUsed: { semantic: 0.5, visual: 0, location: 0.2857, time: 0.2143 },
      },
      attributeOverlap: ["Bellroy brand"],
      attributeConflicts: [],
      explanation: "Match",
      distanceKm: 0.1,
      deltaHours: 1,
      status: "OPEN",
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
    });

    const denied = await getCaseFile(
      new Request("http://localhost:3000/api/matches/lost-1_found-1/case-file", {
        headers: { Authorization: "Bearer token" },
      }),
      { params: Promise.resolve({ id: "lost-1_found-1" }) }
    );
    expect(denied.status).toBe(403);

    mocks.verifyIdToken.mockResolvedValue({ uid: "loser-1", name: "Loser" });
    mocks.getClaimByMatchId.mockResolvedValue(null);
    mocks.getItemById.mockImplementation(async (id: string) => ({
      id,
      ownerId: id === "lost-1" ? "loser-1" : "finder-1",
      type: id === "lost-1" ? "LOST" : "FOUND",
      status: "MATCH_FOUND",
      category: "WALLET_ID",
      title: id === "lost-1" ? "Lost Wallet" : "Found Wallet",
      description: "Wallet",
      occurredAt: "2026-12-09T10:00:00Z",
      location: { lat: 37.78, lng: -122.4, label: "Hub" },
      photo: null,
      publicAttributes: {
        category: "WALLET_ID",
        brand: "Bellroy",
        colour: "Navy",
        publicSummary: "Navy wallet",
      },
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
    }));

    const okRes = await getCaseFile(
      new Request("http://localhost:3000/api/matches/lost-1_found-1/case-file", {
        headers: { Authorization: "Bearer token" },
      }),
      { params: Promise.resolve({ id: "lost-1_found-1" }) }
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { caseFile: { evidenceFor: string[] } };
    expect(body.caseFile.evidenceFor).toContain("Bellroy brand");
  });

  it("GET and POST /api/items/[id]/clarify selects safe question and re-ranks matches", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "loser-1", name: "Loser" });
    mocks.getItemById.mockImplementation(async (id: string) => {
      if (id === "lost-1") {
        return {
          id: "lost-1",
          ownerId: "loser-1",
          type: "LOST",
          status: "MATCH_FOUND",
          category: "ELECTRONICS",
          title: "Lost Headphones",
          description: "Headphones",
          occurredAt: "2026-12-09T10:00:00Z",
          location: { lat: 37.78, lng: -122.4, label: "Hub" },
          photo: null,
          publicAttributes: {
            category: "ELECTRONICS",
            brand: "Sony",
            colour: null,
            publicSummary: "Sony headphones",
          },
          createdAt: "2026-12-09T10:00:00Z",
          updatedAt: "2026-12-09T10:00:00Z",
        };
      }
      return {
        id,
        ownerId: "finder-1",
        type: "FOUND",
        status: "MATCH_FOUND",
        category: "ELECTRONICS",
        title: `Found ${id}`,
        description: "Headphones",
        occurredAt: "2026-12-09T12:00:00Z",
        location: { lat: 37.78, lng: -122.4, label: "Hub" },
        photo: null,
        publicAttributes: {
          category: "ELECTRONICS",
          brand: "Sony",
          colour: id === "f1" ? "Silver" : "Matte Black",
          publicSummary: "Sony headphones",
        },
        createdAt: "2026-12-09T12:00:00Z",
        updatedAt: "2026-12-09T12:00:00Z",
      };
    });
    mocks.getPrivateItemDetails.mockResolvedValue({
      distinguishingMarks: ["Scratch on hinge"],
      visibleText: [],
      sensitiveDetails: ["Serial #9921"],
      rawImagePath: null,
    });
    mocks.listMatchesForItem.mockResolvedValue([
      {
        id: "lost-1_f1",
        lostItemId: "lost-1",
        foundItemId: "f1",
        lostOwnerId: "loser-1",
        foundOwnerId: "finder-1",
        scores: {
          semantic: 0.7,
          visual: null,
          location: 0.8,
          time: 0.7,
          total: 0.7,
          weightsUsed: { semantic: 0.5, visual: 0, location: 0.2857, time: 0.2143 },
        },
        attributeOverlap: [],
        attributeConflicts: [],
        explanation: "Match",
        distanceKm: 0.5,
        deltaHours: 2,
        status: "OPEN",
        createdAt: "2026-12-09T12:00:00Z",
        updatedAt: "2026-12-09T12:00:00Z",
      },
      {
        id: "lost-1_f2",
        lostItemId: "lost-1",
        foundItemId: "f2",
        lostOwnerId: "loser-1",
        foundOwnerId: "finder-1",
        scores: {
          semantic: 0.72,
          visual: null,
          location: 0.8,
          time: 0.7,
          total: 0.72,
          weightsUsed: { semantic: 0.5, visual: 0, location: 0.2857, time: 0.2143 },
        },
        attributeOverlap: [],
        attributeConflicts: [],
        explanation: "Match",
        distanceKm: 0.5,
        deltaHours: 2,
        status: "OPEN",
        createdAt: "2026-12-09T12:00:00Z",
        updatedAt: "2026-12-09T12:00:00Z",
      },
    ]);
    mocks.upsertMatch.mockImplementation(async (m) => ({
      id: `${m.lostItemId}_${m.foundItemId}`,
      ...m,
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    }));

    const qRes = await getClarify(
      new Request("http://localhost:3000/api/items/lost-1/clarify", {
        headers: { Authorization: "Bearer token" },
      }),
      { params: Promise.resolve({ id: "lost-1" }) }
    );
    expect(qRes.status).toBe(200);
    const qBody = (await qRes.json()) as {
      question: { shouldAsk: boolean; attributeKey: string };
    };
    expect(qBody.question.shouldAsk).toBe(true);
    expect(qBody.question.attributeKey).toBe("colour");

    const postRes = await postClarify(
      new Request("http://localhost:3000/api/items/lost-1/clarify", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ attributeKey: "colour", answer: "Silver" }),
      }),
      { params: Promise.resolve({ id: "lost-1" }) }
    );
    expect(postRes.status).toBe(200);
    const postBody = (await postRes.json()) as {
      matches: Array<{ id: string }>;
      deltas: Array<{ matchId: string; delta: number }>;
    };
    expect(postBody.matches[0]?.id).toBe("lost-1_f1");
    expect(postBody.deltas.find((d) => d.matchId === "lost-1_f1")?.delta).toBeGreaterThan(0);
  });
});
