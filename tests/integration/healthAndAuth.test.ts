import { describe, expect, it, vi, beforeEach } from "vitest";

const getUserMock = vi.fn();

vi.mock("@/repositories/supabaseClients", () => ({
  getSupabaseAdminClient: () => ({ auth: { getUser: getUserMock } }),
}));

import { GET as getHealth } from "@/app/api/health/route";
import { GET as getSession } from "@/app/api/auth/session/route";

describe("Phase 1 API routes", () => {
  beforeEach(() => {
    getUserMock.mockReset();
  });

  it("GET /api/health returns ok and non-deprecated Gemini model metadata", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      models: { flash: string; embedding: string; embeddingDimensions: number };
      capabilities: {
        authenticationConfigured: boolean;
        supabaseServerConfigured: boolean;
        itemSchemaReady: boolean;
        geminiConfigured: boolean;
        appSecretPepperConfigured: boolean;
        reportSubmissionReady: boolean;
      };
    };
    expect(body.status).toBe("ok");
    expect(body.models.flash).not.toContain("2.5-flash");
    expect(body.models.embedding).toBe("gemini-embedding-2");
    expect(body.models.embeddingDimensions).toBe(768);
    expect(body.capabilities).toEqual({
      authenticationConfigured: expect.any(Boolean),
      supabaseServerConfigured: false,
      itemSchemaReady: false,
      geminiConfigured: false,
      appSecretPepperConfigured: expect.any(Boolean),
      reportSubmissionReady: false,
    });
  });

  it("GET /api/auth/session rejects missing bearer token with 401", async () => {
    const req = new Request("http://localhost:3000/api/auth/session");
    const res = await getSession(req);
    expect(res.status).toBe(401);
  });

  it("GET /api/auth/session verifies a Supabase access token without leaking email", async () => {
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: "user-123",
          user_metadata: { full_name: "Alex Detective" },
          email: "alex@example.com",
        },
      },
      error: null,
    });
    const req = new Request("http://localhost:3000/api/auth/session", {
      headers: { Authorization: "Bearer valid-token" },
    });
    const res = await getSession(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      authenticated: boolean;
      user: Record<string, unknown>;
    };
    expect(body.authenticated).toBe(true);
    expect(body.user.uid).toBe("user-123");
    expect(body.user.email).toBeUndefined();
  });
});
