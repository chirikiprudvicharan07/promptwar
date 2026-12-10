import { describe, expect, it, vi, beforeEach } from "vitest";

const verifyIdTokenMock = vi.fn();

vi.mock("@/repositories/firebaseAdmin", () => ({
  getAdminAuth: () => ({
    verifyIdToken: verifyIdTokenMock,
  }),
}));

import { GET as getHealth } from "@/app/api/health/route";
import { GET as getSession } from "@/app/api/auth/session/route";

describe("Phase 1 API routes", () => {
  beforeEach(() => {
    verifyIdTokenMock.mockReset();
  });

  it("GET /api/health returns ok and non-deprecated Gemini model metadata", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      models: { flash: string; embedding: string; embeddingDimensions: number };
    };
    expect(body.status).toBe("ok");
    expect(body.models.flash).not.toContain("2.5-flash");
    expect(body.models.embedding).toBe("gemini-embedding-2");
    expect(body.models.embeddingDimensions).toBe(768);
  });

  it("GET /api/auth/session rejects missing bearer token with 401", async () => {
    const req = new Request("http://localhost:3000/api/auth/session");
    const res = await getSession(req);
    expect(res.status).toBe(401);
  });

  it("GET /api/auth/session verifies valid Firebase ID token without leaking email", async () => {
    verifyIdTokenMock.mockResolvedValue({
      uid: "user-123",
      name: "Alex Detective",
      email: "alex@example.com",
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
