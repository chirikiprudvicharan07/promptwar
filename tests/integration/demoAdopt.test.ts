import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/domain/errors";

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  seedDetectiveScenarios: vi.fn(),
}));

vi.mock("@/services/authService", () => ({
  requireAuth: mocks.requireAuth,
}));

vi.mock("@/lib/seedData", () => ({
  seedDetectiveScenarios: mocks.seedDetectiveScenarios,
}));

import { POST } from "@/app/api/demo/adopt/route";

describe("POST /api/demo/adopt", () => {
  beforeEach(() => {
    mocks.requireAuth.mockReset();
    mocks.seedDetectiveScenarios.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects production adoption before authentication or scenario seeding", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await POST(new Request("http://localhost/api/demo/adopt", { method: "POST" }));

    expect(response.status).toBe(403);
    expect(mocks.requireAuth).not.toHaveBeenCalled();
    expect(mocks.seedDetectiveScenarios).not.toHaveBeenCalled();
  });

  it("requires authentication before seeding scenarios outside production", async () => {
    vi.stubEnv("NODE_ENV", "test");
    mocks.requireAuth.mockRejectedValue(new UnauthorizedError("Missing or malformed token."));

    const response = await POST(new Request("http://localhost/api/demo/adopt", { method: "POST" }));

    expect(response.status).toBe(401);
    expect(mocks.requireAuth).toHaveBeenCalledOnce();
    expect(mocks.seedDetectiveScenarios).not.toHaveBeenCalled();
  });
});
