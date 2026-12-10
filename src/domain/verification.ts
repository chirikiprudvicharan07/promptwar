import { MATCHING_CONFIG } from "@/config/matching";
import type { RecoveryState } from "./schemas";

export type VerificationOutcome = "VERIFIED" | "NEEDS_REVIEW" | "RETRY" | "REJECTED";

export interface VerificationEvaluation {
  outcome: VerificationOutcome;
  nextState: RecoveryState;
  attemptsRemaining: number;
}

/**
 * Pure domain verification policy.
 * Code—not the LLM—determines verification pass, human review, retry, or rejection.
 */
export function evaluateVerificationAttempt(
  confidence: number,
  attemptsUsedAfterSubmit: number
): VerificationEvaluation {
  const { maxAttempts, autoApproveThreshold, humanReviewThreshold } = MATCHING_CONFIG.verification;

  const clamped = Math.max(0, Math.min(1, confidence));
  const attemptsRemaining = Math.max(0, maxAttempts - attemptsUsedAfterSubmit);

  if (clamped >= autoApproveThreshold) {
    return {
      outcome: "VERIFIED",
      nextState: "VERIFIED",
      attemptsRemaining,
    };
  }

  if (clamped >= humanReviewThreshold) {
    return {
      outcome: "NEEDS_REVIEW",
      nextState: "NEEDS_REVIEW",
      attemptsRemaining,
    };
  }

  if (attemptsUsedAfterSubmit >= maxAttempts) {
    return {
      outcome: "REJECTED",
      nextState: "REJECTED",
      attemptsRemaining: 0,
    };
  }

  return {
    outcome: "RETRY",
    nextState: "VERIFYING",
    attemptsRemaining,
  };
}
