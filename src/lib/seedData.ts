import { createClaimWithSecrets, appendAgentEvent } from "@/repositories/claimRepo";
import {
  createItemWithPrivateDetails,
  type CreateItemRecordParams,
  type StoredItem,
} from "@/repositories/itemRepo";
import { buildMatchId, upsertMatch } from "@/repositories/matchRepo";
import { computeMatchScore } from "@/domain/scoring";
import type { ItemCategory, ItemType, RecoveryState } from "@/domain/schemas";

function makeDeterministicVector(seedValue: number, dims = 768): number[] {
  const vec = new Array<number>(dims).fill(0);
  let normSq = 0;
  for (let i = 0; i < dims; i++) {
    const val = Math.sin(seedValue * (i + 1)) * 0.1 + (i % 7 === 0 ? 0.2 : 0.02);
    vec[i] = val;
    normSq += val * val;
  }
  const norm = Math.sqrt(normSq) || 1;
  return vec.map((value) => Number((value / norm).toFixed(6)));
}

export interface SeedResult {
  lostClearId: string;
  foundClearId: string;
  clearMatchId: string;
  nearMissLostId: string;
  nearMissFoundId: string;
  fraudFoundId: string;
  fraudClaimId: string;
}

async function seedItem(params: {
  id: string;
  ownerId: string;
  type: ItemType;
  status: RecoveryState;
  category: ItemCategory;
  title: string;
  description: string;
  occurredAt: Date;
  location: StoredItem["location"];
  brand: string;
  colour: string;
  summary: string;
  embeddingSeed: number;
  privateDetails?: {
    distinguishingMarks?: string[];
    visibleText?: string[];
    sensitiveDetails?: string[];
  };
}): Promise<StoredItem> {
  return createItemWithPrivateDetails({
    id: params.id,
    item: {
      ownerId: params.ownerId,
      type: params.type,
      status: params.status,
      category: params.category,
      title: params.title,
      description: params.description,
      occurredAt: params.occurredAt.toISOString(),
      location: params.location,
      photo: null,
      publicAttributes: {
        category: params.category,
        brand: params.brand,
        colour: params.colour,
        publicSummary: params.summary,
      },
    },
    privateDetails: {
      distinguishingMarks: params.privateDetails?.distinguishingMarks ?? [],
      visibleText: params.privateDetails?.visibleText ?? [],
      sensitiveDetails: params.privateDetails?.sensitiveDetails ?? [],
      rawImagePath: null,
    },
    embedding: makeDeterministicVector(params.embeddingSeed),
  } satisfies CreateItemRecordParams);
}

export async function seedDetectiveScenarios(params: {
  loserUid: string;
  finderUid: string;
  prefix?: string;
}): Promise<SeedResult> {
  const prefix = params.prefix ? `${params.prefix}-` : "demo-";
  const now = Date.now();
  const at = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000);
  const lostClearId = `${prefix}lost-wallet`;
  const foundClearId = `${prefix}found-wallet`;
  const nearMissLostId = `${prefix}lost-headphones`;
  const nearMissFoundId = `${prefix}found-headphones`;
  const silverFoundId = `${prefix}found-headphones-silver`;
  const fraudLostId = `${prefix}lost-watch`;
  const fraudFoundId = `${prefix}found-watch`;
  const fraudClaimId = `${prefix}fraud-claim`;
  const reviewClaimId = `${prefix}fraud-shield-review`;
  const clearMatchId = buildMatchId(lostClearId, foundClearId);

  await Promise.all([
    seedItem({
      id: lostClearId,
      ownerId: params.loserUid,
      type: "LOST",
      status: "MATCH_FOUND",
      category: "WALLET_ID",
      title: "Navy Bellroy Slim Leather Wallet",
      description: "Lost near Central Transit Hub Gate B.",
      occurredAt: at(5),
      location: { lat: 37.7897, lng: -122.4014, label: "Central Transit Hub — Main Concourse" },
      brand: "Bellroy",
      colour: "Navy Blue",
      summary: "Navy blue slim leather bifold wallet lost near Central Transit Hub.",
      embeddingSeed: 1.23,
      privateDetails: {
        distinguishingMarks: ["Bottom-right stitch scuff"],
        visibleText: ["A.P."],
        sensitiveDetails: ["Green regional metro card #4412 inside"],
      },
    }),
    seedItem({
      id: foundClearId,
      ownerId: params.finderUid,
      type: "FOUND",
      status: "MATCH_FOUND",
      category: "WALLET_ID",
      title: "Dark Blue Leather Bifold Wallet",
      description: "Found outside Gate B and handed to station security.",
      occurredAt: at(3),
      location: { lat: 37.7899, lng: -122.4012, label: "Central Transit Hub — Gate B Bench" },
      brand: "Bellroy",
      colour: "Navy Blue",
      summary: "Navy blue Bellroy leather wallet found near Gate B.",
      embeddingSeed: 1.23,
      privateDetails: {
        distinguishingMarks: ["Light scuff on bottom-right corner"],
        visibleText: ["A.P."],
        sensitiveDetails: ["Contains a green regional metro card ending in 4412"],
      },
    }),
    seedItem({
      id: nearMissLostId,
      ownerId: params.loserUid,
      type: "LOST",
      status: "MATCH_FOUND",
      category: "ELECTRONICS",
      title: "Silver Sony WH-1000XM5 Headphones",
      description: "Left in Civic Library study room 2B inside a grey felt case.",
      occurredAt: at(36),
      location: { lat: 37.7786, lng: -122.4159, label: "Civic Library — North Entrance" },
      brand: "Sony",
      colour: "Silver",
      summary: "Silver Sony over-ear noise-cancelling headphones.",
      embeddingSeed: 2.71,
    }),
    seedItem({
      id: nearMissFoundId,
      ownerId: params.finderUid,
      type: "FOUND",
      status: "MATCH_FOUND",
      category: "ELECTRONICS",
      title: "Matte Black Over-Ear Headphones",
      description: "Found near Student Union cafe without a carrying case.",
      occurredAt: at(10),
      location: { lat: 37.7219, lng: -122.4782, label: "University Student Union Plaza" },
      brand: "Sony",
      colour: "Matte Black",
      summary: "Matte black Sony over-ear headphones found without a case.",
      embeddingSeed: 2.85,
    }),
    seedItem({
      id: silverFoundId,
      ownerId: params.finderUid,
      type: "FOUND",
      status: "MATCH_FOUND",
      category: "ELECTRONICS",
      title: "Silver Sony Wireless Headphones",
      description: "Found near Civic Library in a grey felt case.",
      occurredAt: at(24),
      location: { lat: 37.7788, lng: -122.4161, label: "Civic Library — Study Annex" },
      brand: "Sony",
      colour: "Silver",
      summary: "Silver Sony over-ear headphones in a felt pouch.",
      embeddingSeed: 2.71,
    }),
    seedItem({
      id: fraudLostId,
      ownerId: params.loserUid,
      type: "LOST",
      status: "REJECTED",
      category: "JEWELRY",
      title: "Titanium Trail Smartwatch",
      description: "Lost near Ferry Terminal.",
      occurredAt: at(50),
      location: { lat: 37.7954, lng: -122.3938, label: "City Waterfront Ferry Terminal" },
      brand: "Apple",
      colour: "Titanium",
      summary: "Titanium smartwatch reported lost near the Ferry Terminal.",
      embeddingSeed: 4.11,
    }),
    seedItem({
      id: fraudFoundId,
      ownerId: params.finderUid,
      type: "FOUND",
      status: "REJECTED",
      category: "JEWELRY",
      title: "Titanium Trail Smartwatch",
      description: "Found at Ferry Terminal waiting bench.",
      occurredAt: at(48),
      location: { lat: 37.7955, lng: -122.3937, label: "City Waterfront Ferry Terminal" },
      brand: "Apple",
      colour: "Titanium",
      summary: "Titanium smartwatch found near Ferry Terminal.",
      embeddingSeed: 4.11,
      privateDetails: {
        distinguishingMarks: ["Tiny dent on action button"],
        visibleText: ["Engraved: MARATHON 2025"],
        sensitiveDetails: ["Orange alpine loop strap", "Lockscreen photo of a golden retriever"],
      },
    }),
  ]);

  const matchSeed = (
    lostItemId: string,
    foundItemId: string,
    options: {
      lostOwnerId: string;
      foundOwnerId: string;
      semanticScore: number;
      distanceKm: number;
      deltaHours: number;
      overlap: string[];
      conflicts: string[];
      explanation: string;
    }
  ) =>
    upsertMatch({
      lostItemId,
      foundItemId,
      lostOwnerId: options.lostOwnerId,
      foundOwnerId: options.foundOwnerId,
      scores: computeMatchScore({
        semanticScore: options.semanticScore,
        visualScore: null,
        distanceKm: options.distanceKm,
        deltaHours: options.deltaHours,
      }),
      attributeOverlap: options.overlap,
      attributeConflicts: options.conflicts,
      explanation: options.explanation,
      distanceKm: options.distanceKm,
      deltaHours: options.deltaHours,
      status: "OPEN",
    });

  await Promise.all([
    matchSeed(lostClearId, foundClearId, {
      lostOwnerId: params.loserUid,
      foundOwnerId: params.finderUid,
      semanticScore: 0.94,
      distanceKm: 0.03,
      deltaHours: 2,
      overlap: ["Bellroy brand", "Navy Blue leather", "Central Transit Hub proximity"],
      conflicts: [],
      explanation:
        "Strong match on Bellroy brand, navy colour, and a location within 30 meters shortly after the loss.",
    }),
    matchSeed(nearMissLostId, nearMissFoundId, {
      lostOwnerId: params.loserUid,
      foundOwnerId: params.finderUid,
      semanticScore: 0.72,
      distanceKm: 8.4,
      deltaHours: 26,
      overlap: ["Sony over-ear headphones"],
      conflicts: ["Colour differs (Silver reported vs Matte Black found)", "No carrying case"],
      explanation:
        "Near miss: both are Sony over-ear headphones, but the found pair is matte black and far from the reported location.",
    }),
    matchSeed(nearMissLostId, silverFoundId, {
      lostOwnerId: params.loserUid,
      foundOwnerId: params.finderUid,
      semanticScore: 0.8,
      distanceKm: 0.1,
      deltaHours: 12,
      overlap: ["Sony brand", "Silver colour", "Civic Library proximity"],
      conflicts: [],
      explanation: "Close match on colour, brand, and Civic Library proximity.",
    }),
    matchSeed(fraudLostId, fraudFoundId, {
      lostOwnerId: params.loserUid,
      foundOwnerId: params.finderUid,
      semanticScore: 0.9,
      distanceKm: 0.02,
      deltaHours: 2,
      overlap: ["Titanium finish", "Ferry Terminal proximity"],
      conflicts: [],
      explanation: "The reported and found smartwatch share close location and item attributes.",
    }),
  ]);

  const rejectedClaim = await createClaimWithSecrets({
    id: fraudClaimId,
    claim: {
      matchId: buildMatchId(fraudLostId, fraudFoundId),
      lostItemId: fraudLostId,
      foundItemId: fraudFoundId,
      claimantId: params.loserUid,
      finderId: params.finderUid,
      status: "REJECTED",
      attemptsUsed: 3,
      questions: [
        { id: "q1", prompt: "What engraving appears on the back case?" },
        { id: "q2", prompt: "What image is shown on the lockscreen?" },
      ],
      lastConfidenceBand: "LOW",
      handover: null,
      idempotencyKeys: [],
    },
    secrets: {
      expectedAnswers: [
        { questionId: "q1", expectedFact: "MARATHON 2025" },
        { questionId: "q2", expectedFact: "Golden retriever dog" },
      ],
      handoverOtpHash: null,
      attemptHistory: [
        {
          submittedAt: at(2).toISOString(),
          answers: [
            { questionId: "q1", answer: "No engraving" },
            { questionId: "q2", answer: "Default blue wallpaper" },
          ],
          confidence: 0.12,
          rationale: "Claimant guessed wrong engraving and lockscreen subject.",
        },
      ],
    },
  });
  await appendAgentEvent(rejectedClaim.id, {
    step: 1,
    toolName: "stateTransition",
    summary: "Claim rejected after 3 failed ownership verification attempts.",
    fromState: "VERIFYING",
    toState: "REJECTED",
  });

  const reviewClaim = await createClaimWithSecrets({
    id: reviewClaimId,
    claim: {
      matchId: `${prefix}shield-match`,
      lostItemId: fraudLostId,
      foundItemId: fraudFoundId,
      claimantId: params.loserUid,
      finderId: params.finderUid,
      status: "NEEDS_REVIEW",
      attemptsUsed: 1,
      questions: [
        { id: "q1", prompt: "What engraving appears on the back case?" },
        { id: "q2", prompt: "What image is shown on the lockscreen?" },
      ],
      lastConfidenceBand: "MEDIUM",
      fraudFlags: [
        {
          code: "COPIED_PUBLIC_LISTING",
          reason: "Answer closely copied details from the public listing.",
        },
        {
          code: "REPEATED_FAILED_CLAIMS",
          reason: "Claimant has prior failed or rejected claims.",
        },
      ],
      handover: null,
      idempotencyKeys: [],
    },
    secrets: {
      expectedAnswers: [
        { questionId: "q1", expectedFact: "MARATHON 2025" },
        { questionId: "q2", expectedFact: "Golden retriever dog" },
      ],
      handoverOtpHash: null,
      attemptHistory: [],
    },
  });
  await appendAgentEvent(reviewClaim.id, {
    step: 1,
    toolName: "stateTransition",
    summary: "Fraud Shield routed the claim to human review; no automatic ban was applied.",
    fromState: "VERIFYING",
    toState: "NEEDS_REVIEW",
  });

  return {
    lostClearId,
    foundClearId,
    clearMatchId,
    nearMissLostId,
    nearMissFoundId,
    fraudFoundId,
    fraudClaimId,
  };
}
