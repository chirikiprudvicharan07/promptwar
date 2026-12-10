import type { ItemCategory, RecoveryState } from "./schemas";

export type FraudFlagCode =
  "REPEATED_FAILED_CLAIMS" | "MANY_UNRELATED_CLAIMS" | "COPIED_PUBLIC_LISTING";

export interface FraudFlag {
  code: FraudFlagCode;
  reason: string;
}

export interface PriorClaimRecord {
  id: string;
  foundItemId: string;
  category?: ItemCategory;
  status: RecoveryState;
  attemptsUsed: number;
}

export interface FraudEvaluationInput {
  currentClaimId: string;
  claimantPriorClaims: readonly PriorClaimRecord[];
  submittedAnswers: ReadonlyArray<{ questionId: string; answer: string }>;
  publicListingTexts: readonly string[];
}

export interface FraudEvaluationResult {
  flagged: boolean;
  flags: FraudFlag[];
  explanation: string | null;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "near",
  "from",
  "that",
  "this",
  "have",
  "inside",
  "found",
  "lost",
  "item",
  "was",
  "for",
]);

function tokenizeMeaningful(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

function answersCopyPublicListing(
  answers: ReadonlyArray<{ answer: string }>,
  publicTexts: readonly string[]
): { copied: boolean; matchedSnippet?: string } {
  const combinedPublic = publicTexts.join(" ").toLowerCase().trim();
  if (!combinedPublic) return { copied: false };

  const publicTokens = new Set(tokenizeMeaningful(combinedPublic));
  if (publicTokens.size === 0) return { copied: false };

  for (const entry of answers) {
    const rawAns = entry.answer.trim();
    const ansLower = rawAns.toLowerCase();

    // Direct long substring copy from public listing
    if (ansLower.length >= 20 && combinedPublic.includes(ansLower)) {
      return { copied: true, matchedSnippet: rawAns.slice(0, 60) };
    }

    const ansTokens = tokenizeMeaningful(ansLower);
    if (ansTokens.length >= 5) {
      const overlapCount = ansTokens.filter((t) => publicTokens.has(t)).length;
      const ratio = overlapCount / ansTokens.length;
      if (overlapCount >= 4 && ratio >= 0.7) {
        return { copied: true, matchedSnippet: rawAns.slice(0, 60) };
      }
    }
  }

  return { copied: false };
}

/**
 * Pure Fraud Shield rule evaluator.
 * Flags suspicious patterns to human review (NEEDS_REVIEW) with a plain-language reason.
 * Never auto-bans any user.
 */
export function evaluateFraudShield(input: FraudEvaluationInput): FraudEvaluationResult {
  const flags: FraudFlag[] = [];
  const otherClaims = input.claimantPriorClaims.filter((c) => c.id !== input.currentClaimId);

  // 1. Repeated failed claims
  const rejectedCount = otherClaims.filter((c) => c.status === "REJECTED").length;
  const highFailureCount = otherClaims.filter(
    (c) => c.attemptsUsed >= 2 && c.status !== "VERIFIED" && c.status !== "RECOVERED"
  ).length;

  if (rejectedCount >= 2 || highFailureCount >= 2) {
    flags.push({
      code: "REPEATED_FAILED_CLAIMS",
      reason: `Claimant has ${Math.max(rejectedCount, highFailureCount)} prior failed or rejected claims.`,
    });
  }

  // 2. Many claims across unrelated items
  const distinctItems = new Set(otherClaims.map((c) => c.foundItemId));
  const distinctCategories = new Set(
    otherClaims.map((c) => c.category).filter((c): c is ItemCategory => Boolean(c))
  );

  if (distinctItems.size >= 3 && (distinctCategories.size === 0 || distinctCategories.size >= 2)) {
    flags.push({
      code: "MANY_UNRELATED_CLAIMS",
      reason: `Claimant has submitted claims across ${distinctItems.size} separate items (${distinctCategories.size || "multiple"} categories).`,
    });
  }

  // 3. Answers copying public listing text
  const copyCheck = answersCopyPublicListing(input.submittedAnswers, input.publicListingTexts);
  if (copyCheck.copied) {
    flags.push({
      code: "COPIED_PUBLIC_LISTING",
      reason: `Answer closely copied text from the public listing ("${copyCheck.matchedSnippet}...").`,
    });
  }

  return {
    flagged: flags.length > 0,
    flags,
    explanation: flags.length > 0 ? flags.map((f) => f.reason).join(" ") : null,
  };
}
