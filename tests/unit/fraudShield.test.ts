import { describe, expect, it } from "vitest";
import { evaluateFraudShield } from "@/domain/fraudShield";

describe("Fraud Shield rules", () => {
  it("flags repeated failed claims without auto-banning", () => {
    const clean = evaluateFraudShield({
      currentClaimId: "c-curr",
      claimantPriorClaims: [
        {
          id: "c-1",
          foundItemId: "f-1",
          category: "WALLET_ID",
          status: "REJECTED",
          attemptsUsed: 3,
        },
      ],
      submittedAnswers: [{ questionId: "q1", answer: "Green metro card" }],
      publicListingTexts: ["Navy leather wallet found near Gate B."],
    });
    expect(clean.flagged).toBe(false);

    const flagged = evaluateFraudShield({
      currentClaimId: "c-curr",
      claimantPriorClaims: [
        {
          id: "c-1",
          foundItemId: "f-1",
          category: "WALLET_ID",
          status: "REJECTED",
          attemptsUsed: 3,
        },
        { id: "c-2", foundItemId: "f-2", category: "KEYS", status: "REJECTED", attemptsUsed: 3 },
      ],
      submittedAnswers: [{ questionId: "q1", answer: "Green metro card" }],
      publicListingTexts: ["Navy leather wallet found near Gate B."],
    });
    expect(flagged.flagged).toBe(true);
    expect(flagged.flags.some((f) => f.code === "REPEATED_FAILED_CLAIMS")).toBe(true);
  });

  it("flags many claims across unrelated items and categories", () => {
    const res = evaluateFraudShield({
      currentClaimId: "c-curr",
      claimantPriorClaims: [
        {
          id: "c-1",
          foundItemId: "f-1",
          category: "WALLET_ID",
          status: "VERIFYING",
          attemptsUsed: 1,
        },
        {
          id: "c-2",
          foundItemId: "f-2",
          category: "ELECTRONICS",
          status: "VERIFYING",
          attemptsUsed: 1,
        },
        {
          id: "c-3",
          foundItemId: "f-3",
          category: "JEWELRY",
          status: "NEEDS_REVIEW",
          attemptsUsed: 1,
        },
      ],
      submittedAnswers: [{ questionId: "q1", answer: "Orange strap" }],
      publicListingTexts: ["Titanium smartwatch found near Ferry Terminal."],
    });
    expect(res.flagged).toBe(true);
    expect(res.flags.some((f) => f.code === "MANY_UNRELATED_CLAIMS")).toBe(true);
  });

  it("flags answers that copy public listing text while allowing short factual answers", () => {
    const genuine = evaluateFraudShield({
      currentClaimId: "c-curr",
      claimantPriorClaims: [],
      submittedAnswers: [{ questionId: "q1", answer: "A. Patel metro card" }],
      publicListingTexts: [
        "Dark Blue Leather Bifold Wallet found on bench outside Gate B ticket counter.",
      ],
    });
    expect(genuine.flagged).toBe(false);

    const copied = evaluateFraudShield({
      currentClaimId: "c-curr",
      claimantPriorClaims: [],
      submittedAnswers: [
        {
          questionId: "q1",
          answer: "Dark Blue Leather Bifold Wallet found on bench outside Gate B ticket counter",
        },
      ],
      publicListingTexts: [
        "Dark Blue Leather Bifold Wallet found on bench outside Gate B ticket counter.",
      ],
    });
    expect(copied.flagged).toBe(true);
    expect(copied.flags.some((f) => f.code === "COPIED_PUBLIC_LISTING")).toBe(true);
  });
});
