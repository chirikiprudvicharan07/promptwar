import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/repositories/firebaseAdmin";
import { buildMatchId } from "@/repositories/matchRepo";
import { computeMatchScore } from "@/domain/scoring";

function makeDeterministicVector(seedValue: number, dims = 768): number[] {
  const vec = new Array<number>(dims).fill(0);
  let normSq = 0;
  for (let i = 0; i < dims; i++) {
    const val = Math.sin(seedValue * (i + 1)) * 0.1 + (i % 7 === 0 ? 0.2 : 0.02);
    vec[i] = val;
    normSq += val * val;
  }
  const norm = Math.sqrt(normSq) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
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

/**
 * Seeds 3 realistic Detective scenarios for a given loserUid and finderUid:
 * 1. Clear Match (Navy Bellroy Wallet -> ready to claim, verify, and recover)
 * 2. Near Miss (Silver vs Matte Black Headphones -> lower confidence, conflicting attributes)
 * 3. Fraudulent Claim (Titanium Smartwatch -> 3 failed attempts -> REJECTED without leaking secrets)
 */
export async function seedDetectiveScenarios(params: {
  loserUid: string;
  finderUid: string;
  prefix?: string;
}): Promise<SeedResult> {
  const db = getAdminDb();
  const p = params.prefix ? `${params.prefix}-` : "demo-";
  const now = Date.now();

  const lostClearId = `${p}lost-wallet`;
  const foundClearId = `${p}found-wallet`;
  const nearMissLostId = `${p}lost-headphones`;
  const nearMissFoundId = `${p}found-headphones`;
  const fraudFoundId = `${p}found-watch`;
  const fraudClaimId = `${p}fraud-claim`;

  const walletVector = makeDeterministicVector(1.23);
  const sonyVector = makeDeterministicVector(2.71);
  const blackPhonesVector = makeDeterministicVector(2.85);
  const watchVector = makeDeterministicVector(4.11);

  const batch = db.batch();

  // --- Scenario 1: Clear Match ---
  batch.set(db.collection("items").doc(lostClearId), {
    ownerId: params.loserUid,
    type: "LOST",
    status: "MATCH_FOUND",
    category: "WALLET_ID",
    title: "Navy Bellroy Slim Leather Wallet",
    description:
      "Lost near Central Transit Hub Gate B. Has a small corner scuff, initials A.P., and a green transit card inside.",
    occurredAt: Timestamp.fromMillis(now - 5 * 3600_000),
    location: {
      lat: 37.7897,
      lng: -122.4014,
      label: "Central Transit Hub — Main Concourse",
    },
    routeStops: [
      {
        order: 1,
        label: "Civic Library — North Entrance",
        lat: 37.7786,
        lng: -122.4159,
        visitedAt: new Date(now - 6 * 3600_000).toISOString(),
      },
      {
        order: 2,
        label: "Central Transit Hub — Main Concourse",
        lat: 37.7897,
        lng: -122.4014,
        visitedAt: new Date(now - 5 * 3600_000).toISOString(),
      },
    ],
    photo: null,
    publicAttributes: {
      category: "WALLET_ID",
      brand: "Bellroy",
      colour: "Navy Blue",
      publicSummary: "Navy blue slim leather bifold wallet lost near Central Transit Hub.",
    },
    embedding: FieldValue.vector(walletVector),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection("items").doc(lostClearId).collection("private").doc("details"), {
    distinguishingMarks: ["Bottom-right stitch scuff"],
    visibleText: ["A.P."],
    sensitiveDetails: ["Green regional metro card #4412 inside"],
    rawImagePath: null,
    createdAt: FieldValue.serverTimestamp(),
  });

  batch.set(db.collection("items").doc(foundClearId), {
    ownerId: params.finderUid,
    type: "FOUND",
    status: "MATCH_FOUND",
    category: "WALLET_ID",
    title: "Dark Blue Leather Bifold Wallet",
    description: "Found on bench outside Gate B ticket counter. Handed to station security desk.",
    occurredAt: Timestamp.fromMillis(now - 3 * 3600_000),
    location: {
      lat: 37.7899,
      lng: -122.4012,
      label: "Central Transit Hub — Gate B Bench",
    },
    photo: {
      storagePath: `items/${params.finderUid}/${foundClearId}/photo.webp`,
      mimeType: "image/webp",
      altText: "Dark blue leather bifold wallet resting on a counter",
      hasPhoto: true,
    },
    publicAttributes: {
      category: "WALLET_ID",
      brand: "Bellroy",
      colour: "Navy Blue",
      publicSummary: "Navy blue Bellroy leather wallet found near Gate B.",
    },
    embedding: FieldValue.vector(walletVector),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection("items").doc(foundClearId).collection("private").doc("details"), {
    distinguishingMarks: ["Light scuff on bottom-right corner"],
    visibleText: ["A.P."],
    sensitiveDetails: ["Contains a green regional metro card ending in 4412"],
    rawImagePath: `items/${params.finderUid}/${foundClearId}/photo.webp`,
    createdAt: FieldValue.serverTimestamp(),
  });

  const clearMatchId = buildMatchId(lostClearId, foundClearId);
  batch.set(db.collection("matches").doc(clearMatchId), {
    lostItemId: lostClearId,
    foundItemId: foundClearId,
    lostOwnerId: params.loserUid,
    foundOwnerId: params.finderUid,
    scores: computeMatchScore({
      semanticScore: 0.94,
      visualScore: null,
      distanceKm: 0.03,
      deltaHours: 2,
    }),
    attributeOverlap: ["Bellroy brand", "Navy Blue leather", "Central Transit Hub proximity"],
    attributeConflicts: [],
    explanation:
      "Strong match on brand (Bellroy), colour (Navy Blue), and location within 30 meters at Central Transit Hub 2 hours after loss.",
    distanceKm: 0.03,
    deltaHours: 2,
    likelyDropZone: "Near Stop 2: Central Transit Hub — Main Concourse",
    status: "OPEN",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  // --- Scenario 2: Near Miss ---
  batch.set(db.collection("items").doc(nearMissLostId), {
    ownerId: params.loserUid,
    type: "LOST",
    status: "MATCH_FOUND",
    category: "ELECTRONICS",
    title: "Silver Sony WH-1000XM5 Headphones",
    description: "Left in Civic Library study room 2B inside grey felt case.",
    occurredAt: Timestamp.fromMillis(now - 36 * 3600_000),
    location: { lat: 37.7786, lng: -122.4159, label: "Civic Library — North Entrance" },
    photo: null,
    publicAttributes: {
      category: "ELECTRONICS",
      brand: "Sony",
      colour: "Silver",
      publicSummary: "Silver Sony over-ear noise-cancelling headphones.",
    },
    embedding: FieldValue.vector(sonyVector),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  batch.set(db.collection("items").doc(nearMissFoundId), {
    ownerId: params.finderUid,
    type: "FOUND",
    status: "MATCH_FOUND",
    category: "ELECTRONICS",
    title: "Matte Black Over-Ear Headphones",
    description: "Found near Student Union cafe table without a carrying case.",
    occurredAt: Timestamp.fromMillis(now - 10 * 3600_000),
    location: { lat: 37.7219, lng: -122.4782, label: "University Student Union Plaza" },
    photo: {
      storagePath: `items/${params.finderUid}/${nearMissFoundId}/photo.webp`,
      mimeType: "image/webp",
      altText: "Matte black over-ear wireless headphones on a wooden desk",
      hasPhoto: true,
    },
    publicAttributes: {
      category: "ELECTRONICS",
      brand: "Sony",
      colour: "Matte Black",
      publicSummary: "Matte black Sony over-ear headphones found without case.",
    },
    embedding: FieldValue.vector(blackPhonesVector),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const nearMissId = buildMatchId(nearMissLostId, nearMissFoundId);
  batch.set(db.collection("matches").doc(nearMissId), {
    lostItemId: nearMissLostId,
    foundItemId: nearMissFoundId,
    lostOwnerId: params.loserUid,
    foundOwnerId: params.finderUid,
    scores: computeMatchScore({
      semanticScore: 0.72,
      visualScore: null,
      distanceKm: 8.4,
      deltaHours: 26,
    }),
    attributeOverlap: ["Sony over-ear headphones"],
    attributeConflicts: [
      "Colour differs (Silver reported vs Matte Black found)",
      "Reported 8.4 km apart without carrying case",
    ],
    explanation:
      "Near miss: both are Sony over-ear headphones, but the found pair is matte black without a case 8.4 km away.",
    distanceKm: 8.4,
    deltaHours: 26,
    status: "OPEN",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  // --- Scenario 3: Fraudulent Claim Rejected After 3 Failed Attempts ---
  batch.set(db.collection("items").doc(fraudFoundId), {
    ownerId: params.finderUid,
    type: "FOUND",
    status: "REJECTED",
    category: "JEWELRY",
    title: "Titanium Trail Smartwatch",
    description: "Found at Ferry Terminal waiting bench with orange alpine loop.",
    occurredAt: Timestamp.fromMillis(now - 48 * 3600_000),
    location: { lat: 37.7955, lng: -122.3937, label: "City Waterfront Ferry Terminal" },
    photo: {
      storagePath: `items/${params.finderUid}/${fraudFoundId}/photo.webp`,
      mimeType: "image/webp",
      altText: "Titanium smartwatch with woven loop band",
      hasPhoto: true,
    },
    publicAttributes: {
      category: "JEWELRY",
      brand: "Apple",
      colour: "Titanium",
      publicSummary: "Titanium smartwatch found near Ferry Terminal.",
    },
    embedding: FieldValue.vector(watchVector),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection("items").doc(fraudFoundId).collection("private").doc("details"), {
    distinguishingMarks: ["Tiny dent on action button"],
    visibleText: ["Engraved: MARATHON 2025"],
    sensitiveDetails: ["Orange alpine loop strap", "Lockscreen photo of golden retriever"],
    rawImagePath: `items/${params.finderUid}/${fraudFoundId}/photo.webp`,
    createdAt: FieldValue.serverTimestamp(),
  });

  batch.set(db.collection("claims").doc(fraudClaimId), {
    matchId: `${p}fraud-match`,
    lostItemId: `${p}fraud-lost`,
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
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection("claims").doc(fraudClaimId).collection("private").doc("secrets"), {
    expectedAnswers: [
      { questionId: "q1", expectedFact: "MARATHON 2025" },
      { questionId: "q2", expectedFact: "Golden retriever dog" },
    ],
    handoverOtpHash: null,
    attemptHistory: [
      {
        submittedAt: new Date(now - 2 * 3600_000).toISOString(),
        answers: [
          { questionId: "q1", answer: "No engraving" },
          { questionId: "q2", answer: "Default blue wallpaper" },
        ],
        confidence: 0.12,
        rationale: "Claimant guessed wrong engraving and lockscreen subject.",
      },
    ],
  });
  batch.set(db.collection("claims").doc(fraudClaimId).collection("agentEvents").doc("step-1"), {
    step: 1,
    toolName: "stateTransition",
    summary: "Claim rejected after 3 failed ownership verification attempts (confidence LOW).",
    fromState: "VERIFYING",
    toState: "REJECTED",
    createdAt: FieldValue.serverTimestamp(),
  });

  // Second close candidate for Best Question demo
  const silverFoundId = `${p}found-headphones-silver`;
  batch.set(db.collection("items").doc(silverFoundId), {
    ownerId: params.finderUid,
    type: "FOUND",
    status: "MATCH_FOUND",
    category: "ELECTRONICS",
    title: "Silver Sony Wireless Headphones",
    description: "Found near Civic Library study carrel inside grey felt case.",
    occurredAt: Timestamp.fromMillis(now - 24 * 3600_000),
    location: { lat: 37.7788, lng: -122.4161, label: "Civic Library — Study Annex" },
    photo: {
      storagePath: `items/${params.finderUid}/${silverFoundId}/photo.webp`,
      mimeType: "image/webp",
      altText: "Silver over-ear headphones in a grey felt pouch",
      hasPhoto: true,
    },
    publicAttributes: {
      category: "ELECTRONICS",
      brand: "Sony",
      colour: "Silver",
      publicSummary: "Silver Sony over-ear headphones in a felt pouch.",
    },
    embedding: FieldValue.vector(sonyVector),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const silverMatchId = buildMatchId(nearMissLostId, silverFoundId);
  batch.set(db.collection("matches").doc(silverMatchId), {
    lostItemId: nearMissLostId,
    foundItemId: silverFoundId,
    lostOwnerId: params.loserUid,
    foundOwnerId: params.finderUid,
    scores: computeMatchScore({
      semanticScore: 0.8,
      visualScore: null,
      distanceKm: 0.1,
      deltaHours: 12,
    }),
    attributeOverlap: ["Sony brand", "Silver colour", "Civic Library proximity"],
    attributeConflicts: [],
    explanation: "Close match on colour, brand, and Civic Library proximity.",
    distanceKm: 0.1,
    deltaHours: 12,
    status: "OPEN",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  // Fraud Shield flagged claim in NEEDS_REVIEW
  const shieldClaimId = `${p}fraud-shield-review`;
  batch.set(db.collection("claims").doc(shieldClaimId), {
    matchId: `${p}shield-match`,
    lostItemId: `${p}shield-lost`,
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
        reason:
          'Answer closely copied text from the public listing ("Titanium Smartwatch found at Ferry Terminal waiting bench...").',
      },
      {
        code: "REPEATED_FAILED_CLAIMS",
        reason: "Claimant has 2 prior failed or rejected claims.",
      },
    ],
    handover: null,
    idempotencyKeys: [],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.collection("claims").doc(shieldClaimId).collection("private").doc("secrets"), {
    expectedAnswers: [
      { questionId: "q1", expectedFact: "MARATHON 2025" },
      { questionId: "q2", expectedFact: "Golden retriever dog" },
    ],
    handoverOtpHash: null,
    attemptHistory: [],
  });
  batch.set(db.collection("claims").doc(shieldClaimId).collection("agentEvents").doc("step-1"), {
    step: 1,
    toolName: "stateTransition",
    summary:
      "Fraud Shield flagged attempt #1 -> NEEDS_REVIEW (copied listing text & prior failures; never auto-banned).",
    fromState: "VERIFYING",
    toState: "NEEDS_REVIEW",
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();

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
