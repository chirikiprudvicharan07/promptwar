import { describe, expect, it } from "vitest";
import { evaluateVerificationAttempt } from "@/domain/verification";

describe("ownership verification threshold and attempt rules", () => {
  it("approves high confidence immediately", () => {
    const res = evaluateVerificationAttempt(0.85, 1);
    expect(res.outcome).toBe("VERIFIED");
    expect(res.nextState).toBe("VERIFIED");
  });

  it("routes uncertain medium confidence to human review (NEEDS_REVIEW)", () => {
    const res = evaluateVerificationAttempt(0.6, 1);
    expect(res.outcome).toBe("NEEDS_REVIEW");
    expect(res.nextState).toBe("NEEDS_REVIEW");
  });

  it("allows retry on low confidence before maxAttempts, then rejects at limit", () => {
    const first = evaluateVerificationAttempt(0.2, 1);
    expect(first.outcome).toBe("RETRY");
    expect(first.nextState).toBe("VERIFYING");
    expect(first.attemptsRemaining).toBe(2);

    const third = evaluateVerificationAttempt(0.2, 3);
    expect(third.outcome).toBe("REJECTED");
    expect(third.nextState).toBe("REJECTED");
    expect(third.attemptsRemaining).toBe(0);
  });
});
