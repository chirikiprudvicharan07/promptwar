import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptOtpForClaimant, hashHandoverOtp } from "@/domain/handover";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  getClaimById: vi.fn(),
  getPrivateClaimSecrets: vi.fn(),
  setClaimHandover: vi.fn(),
  markClaimRecovered: vi.fn(),
  listAgentEvents: vi.fn(),
  appendAgentEvent: vi.fn(),
  getItemById: vi.fn(),
  updateItemStatus: vi.fn(),
  runRecoveryAgentTurn: vi.fn(),
  createNotification: vi.fn(),
  getUserFcmTokens: vi.fn(),
  registerUserFcmToken: vi.fn(),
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

vi.mock("@/repositories/claimRepo", async () => {
  const actual = await vi.importActual<typeof import("@/repositories/claimRepo")>(
    "@/repositories/claimRepo"
  );
  return {
    ...actual,
    getClaimById: mocks.getClaimById,
    getPrivateClaimSecrets: mocks.getPrivateClaimSecrets,
    setClaimHandover: mocks.setClaimHandover,
    markClaimRecovered: mocks.markClaimRecovered,
    listAgentEvents: mocks.listAgentEvents,
    appendAgentEvent: mocks.appendAgentEvent,
  };
});

vi.mock("@/repositories/itemRepo", async () => {
  const actual =
    await vi.importActual<typeof import("@/repositories/itemRepo")>("@/repositories/itemRepo");
  return {
    ...actual,
    getItemById: mocks.getItemById,
    updateItemStatus: mocks.updateItemStatus,
  };
});

vi.mock("@/ai/recoveryAgent", async () => {
  const actual = await vi.importActual<typeof import("@/ai/recoveryAgent")>("@/ai/recoveryAgent");
  return {
    ...actual,
    runRecoveryAgentTurn: mocks.runRecoveryAgentTurn,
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
    registerUserFcmToken: mocks.registerUserFcmToken,
  };
});

import {
  POST as proposeHandover,
  PATCH as confirmHandover,
} from "@/app/api/claims/[id]/handover/route";
import { GET as getClaim } from "@/app/api/claims/[id]/route";
import { POST as registerFcm } from "@/app/api/notifications/fcm/route";

describe("Phase 5 handover and notifications integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserFcmTokens.mockResolvedValue([]);
    mocks.createNotification.mockResolvedValue({ id: "n1" });
    mocks.listAgentEvents.mockResolvedValue([]);
    mocks.appendAgentEvent.mockResolvedValue({ id: "ev1" });
  });

  it("proposes safe handover, hides OTP from finder while showing to claimant, and confirms RECOVERED", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "finder-1", name: "Finder" });
    mocks.getClaimById.mockResolvedValue({
      id: "claim-1",
      matchId: "m-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      claimantId: "loser-1",
      finderId: "finder-1",
      status: "VERIFIED",
      attemptsUsed: 1,
      questions: [],
      lastConfidenceBand: "HIGH",
      handover: null,
      idempotencyKeys: [],
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
    });
    mocks.getItemById.mockResolvedValue({
      id: "found-1",
      photo: null,
    });
    mocks.runRecoveryAgentTurn.mockResolvedValue({
      stepsExecuted: 1,
      finalNote: "Handover scheduled.",
      toolsUsed: ["proposeHandover"],
    });

    const proposeRes = await proposeHandover(
      new Request("http://localhost:3000/api/claims/claim-1/handover", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          venueName: "Central Transit Security Desk",
          venueAddress: "Main Concourse Gate B",
          lat: 37.7897,
          lng: -122.4014,
          scheduledWindow: "Tomorrow 12:00 PM",
        }),
      }),
      { params: Promise.resolve({ id: "claim-1" }) }
    );
    expect(proposeRes.status).toBe(200);
    const proposeBody = (await proposeRes.json()) as { claimantHandoverOtp: string | null };
    // Finder must NOT receive claimant's OTP
    expect(proposeBody.claimantHandoverOtp).toBeNull();
    expect(mocks.setClaimHandover).toHaveBeenCalledTimes(1);

    // Now test claimant reading OTP and finder confirming OTP
    const pepper = "dev-only-secret-pepper-replace-in-prod";
    const otp = "654321";
    const scheduledClaim = {
      id: "claim-1",
      matchId: "m-1",
      lostItemId: "lost-1",
      foundItemId: "found-1",
      claimantId: "loser-1",
      finderId: "finder-1",
      status: "HANDOVER_SCHEDULED" as const,
      attemptsUsed: 1,
      questions: [],
      lastConfidenceBand: "HIGH" as const,
      handover: {
        venueName: "Central Transit Security Desk",
        venueAddress: "Main Concourse Gate B",
        lat: 37.7897,
        lng: -122.4014,
        scheduledWindow: "Tomorrow 12:00 PM",
        otpExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
      },
      idempotencyKeys: [],
      createdAt: "2026-12-09T10:00:00Z",
      updatedAt: "2026-12-09T10:00:00Z",
    };

    mocks.getClaimById.mockResolvedValue(scheduledClaim);
    mocks.getPrivateClaimSecrets.mockResolvedValue({
      expectedAnswers: [],
      handoverOtpHash: hashHandoverOtp("claim-1", otp, pepper),
      encryptedOtpForClaimant: encryptOtpForClaimant(otp, pepper),
      attemptHistory: [],
    });

    mocks.verifyIdToken.mockResolvedValue({ uid: "loser-1", name: "Loser" });
    const claimantViewRes = await getClaim(
      new Request("http://localhost:3000/api/claims/claim-1", {
        headers: { Authorization: "Bearer token" },
      }),
      { params: Promise.resolve({ id: "claim-1" }) }
    );
    const claimantView = (await claimantViewRes.json()) as {
      claimantHandoverOtp: string | null;
    };
    expect(claimantView.claimantHandoverOtp).toBe(otp);

    mocks.verifyIdToken.mockResolvedValue({ uid: "finder-1", name: "Finder" });
    const confirmRes = await confirmHandover(
      new Request("http://localhost:3000/api/claims/claim-1/handover", {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ otpCode: otp }),
      }),
      { params: Promise.resolve({ id: "claim-1" }) }
    );
    expect(confirmRes.status).toBe(200);
    expect(mocks.markClaimRecovered).toHaveBeenCalledWith("claim-1");
  });

  it("retires the legacy push registration endpoint", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "user-1", name: "Alex" });
    const res = await registerFcm(
      new Request("http://localhost:3000/api/notifications/fcm", {
        method: "POST",
        headers: {
          Authorization: "Bearer token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token: "fcm-device-token-1234567890-abcdef" }),
      })
    );
    expect(res.status).toBe(410);
  });
});
