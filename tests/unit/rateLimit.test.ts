import { beforeEach, describe, expect, it } from "vitest";
import { enforceRateLimit, resetRateLimitsForTests } from "@/services/rateLimitService";
import { RateLimitError } from "@/domain/errors";

describe("rateLimitService", () => {
  beforeEach(() => {
    resetRateLimitsForTests();
  });

  it("allows requests within window and blocks excess calls", () => {
    const start = 1_000_000;
    for (let i = 0; i < 8; i++) {
      enforceRateLimit("verifyClaim", "user-1", start + i * 100);
    }
    expect(() => enforceRateLimit("verifyClaim", "user-1", start + 1000)).toThrow(RateLimitError);
  });

  it("resets allowance after window slides past oldest entry", () => {
    const start = 2_000_000;
    for (let i = 0; i < 8; i++) {
      enforceRateLimit("verifyClaim", "user-2", start + i * 10);
    }
    expect(() => enforceRateLimit("verifyClaim", "user-2", start + 61_000)).not.toThrow();
  });
});
