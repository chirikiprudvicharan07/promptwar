import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getMatchById: vi.fn(),
  updateMatchStatus: vi.fn(),
  getItemById: vi.fn(),
  getPrivateItemDetails: vi.fn(),
  updateItemStatus: vi.fn(),
  getSignedReadUrl: vi.fn(),
  generateChallenge: vi.fn(),
  gradeChallenge: vi.fn(),
  runRecoveryAgentTurn: vi.fn(),
  createClaimWithSecrets: vi.fn(),
  getClaimById: vi.fn(),
  getClaimByMatchId: vi.fn(),
  getPrivateClaimSecrets: vi.fn(),
  updateClaimVerification: vi.fn(),
  updateClaimReviewStatus: vi.fn(),
  appendAgentEvent: vi.fn(),
  listAgentEvents: vi.fn(),
  listClaimsForParticipant: vi.fn(),
  createNotification: vi.fn(),
  getUserFcmTokens: vi.fn(),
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
    updateMatchStatus: mocks.updateMatchStatus,
  };
});

vi.mock("@/repositories/itemRepo", async () => {
  const actual =
    await vi.importActual<typeof import("@/repositories/itemRepo")>("@/repositories/itemRepo");
  return {
    ...actual,
    getItemById: mocks.getItemById,
    getPrivateItemDetails: mocks.getPrivateItemDetails,
    updateItemStatus: mocks.updateItemStatus,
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

vi.mock("@/ai/verifyChallenge", () => ({
  generateChallengeQuestionsWithGemini: mocks.generateChallenge,
  gradeChallengeAnswersWithGemini: mocks.gradeChallenge,
}));

vi.mock("@/ai/recoveryAgent", async () => {
  const actual = await vi.importActual<typeof import("@/ai/recoveryAgent")>("@/ai/recoveryAgent");
  return {
    ...actual,
    runRecoveryAgentTurn: mocks.runRecoveryAgentTurn,
  };
});

vi.mock("@/repositories/claimRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/claimRepo")>(
    "@/repositories/claimRepo"
  );
  return {
    ...actual,
    createClaimWithSecrets: mocks.createClaimWithSecrets,
    getClaimById: mocks.getClaimById,
    getClaimByMatchId: mocks.getClaimByMatchId,
    getPrivateClaimSecrets: mocks.getPrivateClaimSecrets,
    updateClaimVerification: mocks.updateClaimVerification,
    updateClaimReviewStatus: mocks.updateClaimReviewStatus,
    appendAgentEvent: mocks.appendAgentEvent,
    listAgentEvents: mocks.listAgentEvents,
    listClaimsForParticipant: mocks.listClaimsForParticipant,
  };
});

vi.mock("@/repositories/notificationRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/notificationRepo")>(
    "@/repositories/notificationRepo"
  );
  return {
    ...actual,
    createNotification: mocks.createNotification,
    getUserFcmTokens: mocks.getUserFcmTokens,
  };
});

import { POST as postClaim } from "@/app/api/claims/route";
import { POST as postVerify } from "@/app/api/claims/[id]/verify/route";
import { POST as postReview } from "@/app/api/claims/[id]/review/route";

describe("Phase 4 verification and recovery agent integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserFcmTokens.mockResolvedValue([]);
    mocks.createNotification.mockResolvedValue({ id: "notif-1" });
    mocks.appendAgentEvent.mockResolvedValue({ id: "ev-1" });
    mocks.listClaimsForParticipant.mockResolvedValue([]);
  });

  it("POST /api/claims creates challenge without leaking expectedAnswers or found photo", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "loser-1", name: "Loser" });
    mocks.getClaimByMatchId.mockResolvedValue(null);
    mocks.getMatchById.mockResolvedValue({
      id: "lost-1_found-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      lostOwnerId: "loser-1",
      foundOwnerId: "finder-1",
      status: "OPEN",
    });
    mocks.getItemById.mockImplementation(async (id: string) => ({
      id,
      ownerId: id === "lost-1" ? "loser-1" : "finder-1",
      type: id === "lost-1" ? "LOST" : "FOUND",
      status: "MATCH_FOUND",
      category: "WALLET_ID",
      title: "Navy Bellroy Wallet",
      description: "Wallet",
      occurredAt: "2026-12-09T10:00:00Z",
      location: { lat: 37.78, lng: -122.4, label: "Hub" },
      photo:
        id === "found-1"
          ? {
              storagePath: "items/finder-1/f1/photo.webp",
              mimeType: "image/webp",
              altText: "Navy wallet",
              hasPhoto: true,
            }
          : null,
      publicAttributes: {
        category: "WALLET_ID",
        brand: "Bellroy",
        colour: "Navy",
        publicSummary: "Navy leather bifold wallet.",
      },
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
    }));
    mocks.getPrivateItemDetails.mockResolvedValue({
      distinguishingMarks: ["Scratch near stitch"],
      visibleText: ["A. PATEL"],
      sensitiveDetails: ["Green transit card #991"],
      rawImagePath: "items/finder-1/f1/photo.webp",
    });
    mocks.generateChallenge.mockResolvedValue({
      questions: [
        { id: "q1", prompt: "What name appears on the ID inside?", expectedFact: "A. PATEL" },
        { id: "q2", prompt: "What colour is the transit card inside?", expectedFact: "Green" },
      ],
    });
    mocks.createClaimWithSecrets.mockImplementation(async (params) => ({
      id: params.id,
      ...params.claim,
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    }));
    mocks.getClaimById.mockImplementation(async (id: string) => ({
      id,
      matchId: "lost-1_found-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      claimantId: "loser-1",
      finderId: "finder-1",
      status: "VERIFYING",
      attemptsUsed: 0,
      questions: [
        { id: "q1", prompt: "What name appears on the ID inside?" },
        { id: "q2", prompt: "What colour is the transit card inside?" },
      ],
      lastConfidenceBand: null,
      handover: null,
      idempotencyKeys: [],
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    }));
    mocks.listAgentEvents.mockResolvedValue([
      {
        id: "ev-1",
        step: 1,
        toolName: "createChallenge",
        summary: "Prepared hidden-attribute challenge.",
        fromState: "CLAIMED",
        toState: "VERIFYING",
        createdAt: "2026-12-09T12:00:00Z",
      },
    ]);
    mocks.runRecoveryAgentTurn.mockImplementation(async ({ executeTool }) => {
      await executeTool("createChallenge", { strategy: "Verify ID name and transit card." });
      return { stepsExecuted: 1, finalNote: "Challenge ready.", toolsUsed: ["createChallenge"] };
    });

    const res = await postClaim(
      new Request("http://localhost:3000/api/claims", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ matchId: "lost-1_found-1" }),
      })
    );

    expect(res.status).toBe(201);
    const json = (await res.json()) as {
      claim: { questions: Array<{ expectedFact?: string }>; status: string };
      foundPhotoUrl: string | null;
    };
    expect(json.claim.status).toBe("VERIFYING");
    expect(json.foundPhotoUrl).toBeNull();
    expect(json.claim.questions[0]?.expectedFact).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain("A. PATEL");
  });

  it("POST /api/claims/[id]/verify routes uncertain score to NEEDS_REVIEW and allows finder review", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "loser-1", name: "Loser" });
    mocks.getClaimById.mockResolvedValue({
      id: "claim-1",
      matchId: "lost-1_found-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      claimantId: "loser-1",
      finderId: "finder-1",
      status: "VERIFYING",
      attemptsUsed: 0,
      questions: [
        { id: "q1", prompt: "What name appears on the ID inside?" },
        { id: "q2", prompt: "What colour is the transit card inside?" },
      ],
      lastConfidenceBand: null,
      handover: null,
      idempotencyKeys: [],
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    });
    mocks.getPrivateClaimSecrets.mockResolvedValue({
      expectedAnswers: [
        { questionId: "q1", expectedFact: "A. PATEL" },
        { questionId: "q2", expectedFact: "Green" },
      ],
      handoverOtpHash: null,
      attemptHistory: [],
    });
    mocks.gradeChallenge.mockResolvedValue({
      overallConfidence: 0.62,
      perQuestionScores: [
        { questionId: "q1", score: 0.9, matched: true },
        { questionId: "q2", score: 0.3, matched: false },
      ],
      rationale: "Name matches; unsure on card colour.",
    });
    mocks.listAgentEvents.mockResolvedValue([]);
    mocks.getItemById.mockResolvedValue({
      id: "found-1",
      title: "Navy Bellroy Wallet",
      description: "Found at transit hub bench.",
      publicAttributes: {
        category: "WALLET_ID",
        brand: "Bellroy",
        colour: "Navy",
        publicSummary: "Navy bifold wallet.",
      },
      photo: { storagePath: "items/finder-1/f1/photo.webp", hasPhoto: true },
    });

    const verifyRes = await postVerify(
      new Request("http://localhost:3000/api/claims/claim-1/verify", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          answers: [
            { questionId: "q1", answer: "Patel" },
            { questionId: "q2", answer: "Blue maybe" },
          ],
          idempotencyKey: "idem-key-12345678",
        }),
      }),
      { params: Promise.resolve({ id: "claim-1" }) }
    );

    expect(verifyRes.status).toBe(200);
    expect(mocks.updateClaimVerification).toHaveBeenCalledWith(
      expect.objectContaining({ status: "NEEDS_REVIEW" })
    );

    // Finder reviews NEEDS_REVIEW claim -> VERIFIED
    mocks.verifyIdToken.mockResolvedValue({ uid: "finder-1", name: "Finder" });
    mocks.getClaimById.mockResolvedValue({
      id: "claim-1",
      matchId: "lost-1_found-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      claimantId: "loser-1",
      finderId: "finder-1",
      status: "NEEDS_REVIEW",
      attemptsUsed: 1,
      questions: [],
      lastConfidenceBand: "MEDIUM",
      handover: null,
      idempotencyKeys: ["idem-key-12345678"],
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    });

    const reviewRes = await postReview(
      new Request("http://localhost:3000/api/claims/claim-1/review", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          decision: "APPROVE",
          note: "Surname matches the card clearly.",
        }),
      }),
      { params: Promise.resolve({ id: "claim-1" }) }
    );
    expect(reviewRes.status).toBe(200);
    expect(mocks.updateClaimReviewStatus).toHaveBeenCalledWith({
      claimId: "claim-1",
      status: "VERIFIED",
    });
  });
});
