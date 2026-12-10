import { getServerEnv } from "@/config/env";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/domain/errors";
import {
  encryptOtpForClaimant,
  generateSixDigitOtp,
  hashHandoverOtp,
  suggestSafePublicVenue,
  verifyHandoverOtp,
  type PublicVenueSuggestion,
} from "@/domain/handover";
import { assertTransition } from "@/domain/stateMachine";
import { runRecoveryAgentTurn } from "@/ai/recoveryAgent";
import {
  appendAgentEvent,
  getClaimById,
  getPrivateClaimSecrets,
  listAgentEvents,
  markClaimRecovered,
  setClaimHandover,
} from "@/repositories/claimRepo";
import { getItemById, updateItemStatus } from "@/repositories/itemRepo";
import { assertParticipant, type AuthenticatedUser } from "./authService";
import { sendUserNotification } from "./notificationService";
import { getClaimBundleForUser, type ClaimDetailBundle } from "./verificationService";

export async function getSuggestedVenueForClaim(
  claimId: string,
  requesterUid: string
): Promise<PublicVenueSuggestion> {
  const claim = await getClaimById(claimId);
  if (!claim) {
    throw new NotFoundError("Claim");
  }
  assertParticipant([claim.claimantId, claim.finderId], requesterUid, "claim");

  const [lostItem, foundItem] = await Promise.all([
    getItemById(claim.lostItemId),
    getItemById(claim.foundItemId),
  ]);
  if (!lostItem || !foundItem) {
    throw new NotFoundError("Matched items");
  }

  return suggestSafePublicVenue(lostItem.location, foundItem.location);
}

export async function proposeClaimHandover(params: {
  user: AuthenticatedUser;
  claimId: string;
  venueName: string;
  venueAddress: string;
  lat: number;
  lng: number;
  scheduledWindow: string;
}): Promise<ClaimDetailBundle> {
  const claim = await getClaimById(params.claimId);
  if (!claim) {
    throw new NotFoundError("Claim");
  }
  assertParticipant([claim.claimantId, claim.finderId], params.user.uid, "claim");

  const actor = params.user.uid === claim.finderId ? "FINDER" : "LOSER";
  assertTransition(claim.status, "HANDOVER_SCHEDULED", actor);

  const env = getServerEnv();
  const otp = generateSixDigitOtp();
  const otpHash = hashHandoverOtp(claim.id, otp, env.APP_SECRET_PEPPER);
  const encryptedOtpForClaimant = encryptOtpForClaimant(otp, env.APP_SECRET_PEPPER);
  const otpExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  await setClaimHandover({
    claimId: claim.id,
    status: "HANDOVER_SCHEDULED",
    handover: {
      venueName: params.venueName,
      venueAddress: params.venueAddress,
      lat: params.lat,
      lng: params.lng,
      scheduledWindow: params.scheduledWindow,
      otpExpiresAt,
    },
    otpHash,
    encryptedOtpForClaimant,
  });

  await Promise.all([
    updateItemStatus(claim.lostItemId, "HANDOVER_SCHEDULED"),
    updateItemStatus(claim.foundItemId, "HANDOVER_SCHEDULED"),
  ]);

  const events = await listAgentEvents(claim.id);
  let stepCounter = (events[events.length - 1]?.step ?? 0) + 1;

  try {
    await runRecoveryAgentTurn({
      objective:
        "Record safe public handover proposal and notify both participants without sharing phone numbers or emails.",
      contextSummary: `Venue: ${params.venueName}, Window: ${params.scheduledWindow}`,
      executeTool: async (toolName, args) => {
        if (toolName === "proposeHandover") {
          await appendAgentEvent(claim.id, {
            step: stepCounter++,
            toolName,
            summary: String(args.reason ?? `Proposed safe public handover at ${params.venueName}.`),
            fromState: "VERIFIED",
            toState: "HANDOVER_SCHEDULED",
          });
          return { scheduled: true };
        }
        await appendAgentEvent(claim.id, {
          step: stepCounter++,
          toolName,
          summary: `Agent executed ${toolName} during handover scheduling.`,
          fromState: "HANDOVER_SCHEDULED",
          toState: "HANDOVER_SCHEDULED",
        });
        return { ok: true };
      },
    });
  } catch (err) {
    console.warn("Handover agent log fallback:", err);
    await appendAgentEvent(claim.id, {
      step: stepCounter++,
      toolName: "proposeHandover",
      summary: `Scheduled safe public handover at ${params.venueName} (${params.scheduledWindow}).`,
      fromState: "VERIFIED",
      toState: "HANDOVER_SCHEDULED",
    });
  }

  await Promise.all([
    sendUserNotification({
      userId: claim.claimantId,
      type: "HANDOVER_PROPOSED",
      title: "Safe handover scheduled",
      body: `Meet at ${params.venueName} (${params.scheduledWindow}). Open your claim to view your 6-digit recovery code.`,
      claimId: claim.id,
    }),
    sendUserNotification({
      userId: claim.finderId,
      type: "HANDOVER_PROPOSED",
      title: "Handover scheduled",
      body: `Meet at ${params.venueName} (${params.scheduledWindow}). Ask the verified owner for the 6-digit code to complete recovery.`,
      claimId: claim.id,
    }),
  ]);

  return getClaimBundleForUser(claim.id, params.user.uid);
}

export async function confirmClaimHandover(params: {
  user: AuthenticatedUser;
  claimId: string;
  otpCode: string;
}): Promise<ClaimDetailBundle> {
  const claim = await getClaimById(params.claimId);
  if (!claim) {
    throw new NotFoundError("Claim");
  }
  if (claim.finderId !== params.user.uid) {
    throw new ForbiddenError(
      "Only the finder may confirm handover with the owner's one-time code."
    );
  }

  assertTransition(claim.status, "RECOVERED", "FINDER");

  if (!claim.handover) {
    throw new ConflictError("No handover has been scheduled yet.");
  }
  if (Date.parse(claim.handover.otpExpiresAt) < Date.now()) {
    throw new ValidationError("Handover one-time code has expired.");
  }

  const secrets = await getPrivateClaimSecrets(claim.id);
  if (!secrets?.handoverOtpHash) {
    throw new ConflictError("Handover one-time code is not active.");
  }

  const env = getServerEnv();
  const ok = verifyHandoverOtp(
    claim.id,
    params.otpCode,
    secrets.handoverOtpHash,
    env.APP_SECRET_PEPPER
  );
  if (!ok) {
    throw new ValidationError("Invalid one-time handover code.");
  }

  await markClaimRecovered(claim.id);
  await Promise.all([
    updateItemStatus(claim.lostItemId, "RECOVERED"),
    updateItemStatus(claim.foundItemId, "RECOVERED"),
  ]);

  const events = await listAgentEvents(claim.id);
  const nextStep = (events[events.length - 1]?.step ?? 0) + 1;
  await appendAgentEvent(claim.id, {
    step: nextStep,
    toolName: "stateTransition",
    summary: "Finder confirmed one-time handover code. Item marked RECOVERED.",
    fromState: "HANDOVER_SCHEDULED",
    toState: "RECOVERED",
  });

  await Promise.all([
    sendUserNotification({
      userId: claim.claimantId,
      type: "RECOVERED",
      title: "Item recovered!",
      body: "Handover confirmed with one-time code. Case closed as RECOVERED.",
      claimId: claim.id,
    }),
    sendUserNotification({
      userId: claim.finderId,
      type: "RECOVERED",
      title: "Handover complete!",
      body: "Thank you for returning the item safely. Case closed as RECOVERED.",
      claimId: claim.id,
    }),
  ]);

  return getClaimBundleForUser(claim.id, params.user.uid);
}
