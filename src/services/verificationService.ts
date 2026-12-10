import { randomUUID } from "node:crypto";
import { getServerEnv } from "@/config/env";
import { MATCHING_CONFIG } from "@/config/matching";
import { ConflictError, ForbiddenError, NotFoundError } from "@/domain/errors";
import { decryptOtpForClaimant } from "@/domain/handover";
import { evaluateFraudShield } from "@/domain/fraudShield";
import { assertTransition } from "@/domain/stateMachine";
import { evaluateVerificationAttempt } from "@/domain/verification";
import { runRecoveryAgentTurn } from "@/ai/recoveryAgent";
import {
  generateChallengeQuestionsWithGemini,
  gradeChallengeAnswersWithGemini,
} from "@/ai/verifyChallenge";
import {
  appendAgentEvent,
  createClaimWithSecrets,
  getClaimById,
  getClaimByMatchId,
  getPrivateClaimSecrets,
  listAgentEvents,
  listClaimsForParticipant,
  updateClaimReviewStatus,
  updateClaimVerification,
  type AgentTimelineEvent,
  type StoredClaim,
} from "@/repositories/claimRepo";
import { getItemById, getPrivateItemDetails, updateItemStatus } from "@/repositories/itemRepo";
import { getMatchById, updateMatchStatus } from "@/repositories/matchRepo";
import { getSignedReadUrl } from "@/repositories/storageRepo";
import { assertParticipant, type AuthenticatedUser } from "./authService";
import { sendUserNotification } from "./notificationService";
import { enforceRateLimit } from "./rateLimitService";

export interface ClaimDetailBundle {
  claim: StoredClaim;
  timeline: AgentTimelineEvent[];
  foundPhotoUrl: string | null;
  claimantHandoverOtp: string | null;
}

function toConfidenceBand(confidence: number): "HIGH" | "MEDIUM" | "LOW" {
  if (confidence >= MATCHING_CONFIG.verification.autoApproveThreshold) return "HIGH";
  if (confidence >= MATCHING_CONFIG.verification.humanReviewThreshold) return "MEDIUM";
  return "LOW";
}

export async function startClaimForMatch(
  user: AuthenticatedUser,
  matchId: string,
  idempotencyKey?: string
): Promise<ClaimDetailBundle> {
  const existing = await getClaimByMatchId(matchId);
  if (existing) {
    assertParticipant([existing.claimantId, existing.finderId], user.uid, "claim");
    return getClaimBundleForUser(existing.id, user.uid);
  }

  const match = await getMatchById(matchId);
  if (!match) {
    throw new NotFoundError("Match");
  }

  // Claimant is the lost-item owner (or another non-finder user if claiming an unmatched found item)
  if (match.lostOwnerId !== user.uid) {
    throw new ForbiddenError("Only the owner of the matched lost report may claim it.");
  }

  const [foundItem, foundPrivate, lostItem] = await Promise.all([
    getItemById(match.foundItemId),
    getPrivateItemDetails(match.foundItemId),
    getItemById(match.lostItemId),
  ]);

  if (!foundItem || !lostItem) {
    throw new NotFoundError("Matched item");
  }

  assertTransition(lostItem.status, "CLAIMED", "LOSER");

  const challenge = await generateChallengeQuestionsWithGemini({
    itemTitle: foundItem.title,
    publicSummary: foundItem.publicAttributes.publicSummary,
    distinguishingMarks: foundPrivate?.distinguishingMarks ?? [],
    visibleText: foundPrivate?.visibleText ?? [],
    sensitiveDetails: foundPrivate?.sensitiveDetails ?? [],
  });

  const claimId = randomUUID();
  const publicQuestions = challenge.questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    hint: q.hint,
  }));
  const expectedAnswers = challenge.questions.map((q) => ({
    questionId: q.id,
    expectedFact: q.expectedFact,
  }));

  assertTransition("CLAIMED", "VERIFYING", "SYSTEM");

  await createClaimWithSecrets({
    id: claimId,
    claim: {
      matchId: match.id,
      lostItemId: match.lostItemId,
      foundItemId: match.foundItemId,
      claimantId: user.uid,
      finderId: match.foundOwnerId,
      status: "VERIFYING",
      attemptsUsed: 0,
      questions: publicQuestions,
      lastConfidenceBand: null,
      handover: null,
      idempotencyKeys: idempotencyKey ? [idempotencyKey] : [],
    },
    secrets: {
      expectedAnswers,
      handoverOtpHash: null,
      attemptHistory: [],
    },
  });

  await Promise.all([
    updateItemStatus(lostItem.id, "VERIFYING"),
    updateItemStatus(foundItem.id, "VERIFYING"),
    updateMatchStatus(match.id, "CLAIMED"),
  ]);

  let stepCounter = 1;
  await appendAgentEvent(claimId, {
    step: stepCounter++,
    toolName: "stateTransition",
    summary: "Claim initiated by lost-item owner; state transitioned to VERIFYING.",
    fromState: "MATCH_FOUND",
    toState: "VERIFYING",
  });

  // Run bounded Gemini function-calling recovery agent turn (allow-listed tools only)
  try {
    await runRecoveryAgentTurn({
      objective:
        "Confirm the hidden-attribute challenge is ready and notify the finder and claimant without exposing private details.",
      contextSummary: `Claim ${claimId} for ${foundItem.title}. ${publicQuestions.length} challenge questions generated.`,
      executeTool: async (toolName, args) => {
        if (toolName === "createChallenge") {
          await appendAgentEvent(claimId, {
            step: stepCounter++,
            toolName,
            summary: String(args.strategy ?? "Prepared hidden-attribute challenge questions."),
            fromState: "CLAIMED",
            toState: "VERIFYING",
          });
          return { ok: true, questionCount: publicQuestions.length };
        }
        if (toolName === "notifyUser") {
          const role = String(args.recipientRole ?? "FINDER").toUpperCase();
          const targetUid = role === "LOSER" ? user.uid : match.foundOwnerId;
          await sendUserNotification({
            userId: targetUid,
            type: "VERIFICATION_RESULT",
            title: String(args.title ?? "Ownership verification started"),
            body: String(
              args.body ?? "A claimant has started ownership verification for a matched item."
            ),
            claimId,
            itemId: foundItem.id,
            matchId: match.id,
          });
          await appendAgentEvent(claimId, {
            step: stepCounter++,
            toolName,
            summary: `Notified ${role} regarding verification start.`,
            fromState: "VERIFYING",
            toState: "VERIFYING",
          });
          return { notified: true };
        }
        await appendAgentEvent(claimId, {
          step: stepCounter++,
          toolName,
          summary: `Recorded agent tool step: ${toolName}.`,
          fromState: "VERIFYING",
          toState: "VERIFYING",
        });
        return { ok: true };
      },
    });
  } catch (err) {
    // Deterministic workflow still guarantees notification & challenge readiness even if agent turn fails
    console.warn("Recovery agent turn fallback on startClaimForMatch:", err);
    await sendUserNotification({
      userId: match.foundOwnerId,
      type: "VERIFICATION_RESULT",
      title: "Claimant started verification",
      body: `Someone is verifying ownership for "${foundItem.title}".`,
      claimId,
      itemId: foundItem.id,
      matchId: match.id,
    });
  }

  return getClaimBundleForUser(claimId, user.uid);
}

export async function submitClaimAnswers(params: {
  user: AuthenticatedUser;
  claimId: string;
  answers: Array<{ questionId: string; answer: string }>;
  idempotencyKey?: string;
}): Promise<ClaimDetailBundle> {
  enforceRateLimit("verifyClaim", params.user.uid);

  const claim = await getClaimById(params.claimId);
  if (!claim) {
    throw new NotFoundError("Claim");
  }
  if (claim.claimantId !== params.user.uid) {
    throw new ForbiddenError("Only the claimant may submit verification answers.");
  }

  // Idempotency guard
  if (params.idempotencyKey && claim.idempotencyKeys.includes(params.idempotencyKey)) {
    return getClaimBundleForUser(claim.id, params.user.uid);
  }

  if (claim.status !== "VERIFYING") {
    throw new ConflictError(`Claim is currently ${claim.status} and cannot accept answers.`);
  }

  if (claim.attemptsUsed >= MATCHING_CONFIG.verification.maxAttempts) {
    throw new ConflictError("Maximum verification attempts reached.");
  }

  const secrets = await getPrivateClaimSecrets(claim.id);
  if (!secrets) {
    throw new NotFoundError("Claim verification secrets");
  }

  const gradeQuestions = claim.questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    expectedFact: secrets.expectedAnswers.find((e) => e.questionId === q.id)?.expectedFact ?? "",
  }));

  const grade = await gradeChallengeAnswersWithGemini({
    questions: gradeQuestions,
    claimantAnswers: params.answers,
  });

  const nextAttemptsUsed = claim.attemptsUsed + 1;
  const evaluation = evaluateVerificationAttempt(grade.overallConfidence, nextAttemptsUsed);

  const [priorClaims, foundItem] = await Promise.all([
    listClaimsForParticipant(params.user.uid),
    getItemById(claim.foundItemId),
  ]);

  const fraudResult = evaluateFraudShield({
    currentClaimId: claim.id,
    claimantPriorClaims: priorClaims.map((c) => ({
      id: c.id,
      foundItemId: c.foundItemId,
      status: c.status,
      attemptsUsed: c.attemptsUsed,
    })),
    submittedAnswers: params.answers,
    publicListingTexts: foundItem
      ? [foundItem.title, foundItem.description, foundItem.publicAttributes.publicSummary]
      : [],
  });

  // Fraud Shield sends flagged claims to human review (never auto-bans anyone)
  const finalState =
    fraudResult.flagged && evaluation.nextState !== "REJECTED"
      ? "NEEDS_REVIEW"
      : evaluation.nextState;
  const finalOutcome =
    fraudResult.flagged && evaluation.outcome !== "REJECTED" ? "NEEDS_REVIEW" : evaluation.outcome;

  assertTransition("VERIFYING", finalState, "SYSTEM");

  await updateClaimVerification({
    claimId: claim.id,
    status: finalState,
    attemptsUsed: nextAttemptsUsed,
    lastConfidenceBand: toConfidenceBand(grade.overallConfidence),
    fraudFlags: fraudResult.flagged ? fraudResult.flags : undefined,
    idempotencyKey: params.idempotencyKey,
    attemptRecord: {
      submittedAt: new Date().toISOString(),
      answers: params.answers,
      confidence: grade.overallConfidence,
      rationale: grade.rationale,
    },
  });

  if (finalState !== "VERIFYING") {
    await Promise.all([
      updateItemStatus(claim.lostItemId, finalState),
      updateItemStatus(claim.foundItemId, finalState),
    ]);
  }

  const existingEvents = await listAgentEvents(claim.id);
  const nextStep = (existingEvents[existingEvents.length - 1]?.step ?? 0) + 1;

  const summaryMsg = fraudResult.flagged
    ? `Fraud Shield flagged attempt #${nextAttemptsUsed} -> NEEDS_REVIEW: ${fraudResult.explanation}`
    : `Server graded attempt #${nextAttemptsUsed} (${toConfidenceBand(grade.overallConfidence)} confidence) -> ${finalState}.`;

  await appendAgentEvent(claim.id, {
    step: nextStep,
    toolName: "stateTransition",
    summary: summaryMsg,
    fromState: "VERIFYING",
    toState: finalState,
  });

  if (finalOutcome === "VERIFIED") {
    await Promise.all([
      sendUserNotification({
        userId: claim.claimantId,
        type: "VERIFICATION_RESULT",
        title: "Ownership verified!",
        body: "Your answers matched. Full item details are unlocked—coordinate handover next.",
        claimId: claim.id,
      }),
      sendUserNotification({
        userId: claim.finderId,
        type: "VERIFICATION_RESULT",
        title: "Claimant verified",
        body: "Ownership was verified. Propose a safe public handover place.",
        claimId: claim.id,
      }),
    ]);
  } else if (finalOutcome === "NEEDS_REVIEW") {
    await sendUserNotification({
      userId: claim.finderId,
      type: "VERIFICATION_RESULT",
      title: fraudResult.flagged
        ? "Claim flagged by Fraud Shield for review"
        : "Claim needs your human review",
      body: fraudResult.flagged
        ? `Routed to human review: ${fraudResult.explanation}`
        : "Verification confidence was uncertain. Review the claim in your Review Queue.",
      claimId: claim.id,
    });
  } else if (finalOutcome === "REJECTED") {
    await sendUserNotification({
      userId: claim.claimantId,
      type: "VERIFICATION_RESULT",
      title: "Verification unsuccessful",
      body: "Maximum verification attempts reached. This claim has been rejected.",
      claimId: claim.id,
    });
  }

  return getClaimBundleForUser(claim.id, params.user.uid);
}

export async function reviewUncertainClaim(params: {
  user: AuthenticatedUser;
  claimId: string;
  decision: "APPROVE" | "REJECT";
  note: string;
}): Promise<ClaimDetailBundle> {
  const claim = await getClaimById(params.claimId);
  if (!claim) {
    throw new NotFoundError("Claim");
  }
  if (claim.finderId !== params.user.uid) {
    throw new ForbiddenError("Only the item finder may review this claim.");
  }

  const targetState = params.decision === "APPROVE" ? "VERIFIED" : "REJECTED";
  assertTransition(claim.status, targetState, "FINDER");

  await updateClaimReviewStatus({ claimId: claim.id, status: targetState });
  await Promise.all([
    updateItemStatus(claim.lostItemId, targetState),
    updateItemStatus(claim.foundItemId, targetState),
  ]);

  const events = await listAgentEvents(claim.id);
  const nextStep = (events[events.length - 1]?.step ?? 0) + 1;
  await appendAgentEvent(claim.id, {
    step: nextStep,
    toolName: "stateTransition",
    summary: `Finder reviewed uncertain claim (${params.decision}): ${params.note}`,
    fromState: claim.status,
    toState: targetState,
  });

  await sendUserNotification({
    userId: claim.claimantId,
    type: "VERIFICATION_RESULT",
    title: targetState === "VERIFIED" ? "Claim approved after review" : "Claim rejected",
    body:
      targetState === "VERIFIED"
        ? "The finder approved your claim. Handover scheduling is now unlocked."
        : "The finder did not confirm ownership after review.",
    claimId: claim.id,
  });

  return getClaimBundleForUser(claim.id, params.user.uid);
}

export async function getClaimBundleForUser(
  claimId: string,
  requesterUid: string
): Promise<ClaimDetailBundle> {
  const claim = await getClaimById(claimId);
  if (!claim) {
    throw new NotFoundError("Claim");
  }
  assertParticipant([claim.claimantId, claim.finderId], requesterUid, "claim");

  const [timeline, foundItem] = await Promise.all([
    listAgentEvents(claim.id),
    getItemById(claim.foundItemId),
  ]);

  const unlockedForClaimant =
    claim.status === "VERIFIED" ||
    claim.status === "HANDOVER_SCHEDULED" ||
    claim.status === "RECOVERED";

  let foundPhotoUrl: string | null = null;
  if (
    foundItem?.photo?.hasPhoto &&
    foundItem.photo.storagePath &&
    (requesterUid === claim.finderId || unlockedForClaimant)
  ) {
    foundPhotoUrl = await getSignedReadUrl(foundItem.photo.storagePath);
  }

  let claimantHandoverOtp: string | null = null;
  if (requesterUid === claim.claimantId && claim.status === "HANDOVER_SCHEDULED") {
    const secrets = await getPrivateClaimSecrets(claim.id);
    if (secrets?.encryptedOtpForClaimant) {
      claimantHandoverOtp = decryptOtpForClaimant(
        secrets.encryptedOtpForClaimant,
        getServerEnv().APP_SECRET_PEPPER
      );
    }
  }

  return {
    claim,
    timeline,
    foundPhotoUrl,
    claimantHandoverOtp,
  };
}

export async function listClaimsForUser(
  requesterUid: string,
  statusFilter?: string
): Promise<StoredClaim[]> {
  const claims = await listClaimsForParticipant(requesterUid);
  if (statusFilter) {
    return claims.filter((c) => c.status === statusFilter);
  }
  return claims;
}
