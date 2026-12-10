import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "./firebaseAdmin";
import type { RecoveryState } from "@/domain/schemas";

export interface ChallengeQuestionPublic {
  id: string;
  prompt: string;
  hint?: string;
}

export interface HandoverPublicInfo {
  venueName: string;
  venueAddress: string;
  lat: number;
  lng: number;
  scheduledWindow: string;
  otpExpiresAt: string;
}

import type { FraudFlag } from "@/domain/fraudShield";

export interface StoredClaim {
  id: string;
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  claimantId: string;
  finderId: string;
  status: RecoveryState;
  attemptsUsed: number;
  questions: ChallengeQuestionPublic[];
  lastConfidenceBand: "HIGH" | "MEDIUM" | "LOW" | null;
  fraudFlags?: FraudFlag[];
  handover: HandoverPublicInfo | null;
  idempotencyKeys: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PrivateClaimSecrets {
  expectedAnswers: Array<{ questionId: string; expectedFact: string }>;
  handoverOtpHash: string | null;
  encryptedOtpForClaimant?: string | null;
  attemptHistory: Array<{
    submittedAt: string;
    answers: Array<{ questionId: string; answer: string }>;
    confidence: number;
    rationale: string;
  }>;
}

export interface AgentTimelineEvent {
  id: string;
  step: number;
  toolName: string;
  summary: string;
  fromState: RecoveryState;
  toState: RecoveryState;
  createdAt: string;
}

const CLAIMS_COLLECTION = "claims";

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

function docToClaim(id: string, data: FirebaseFirestore.DocumentData): StoredClaim {
  const handoverRaw = data.handover as Record<string, unknown> | null | undefined;
  return {
    id,
    matchId: String(data.matchId ?? ""),
    lostItemId: String(data.lostItemId ?? ""),
    foundItemId: String(data.foundItemId ?? ""),
    claimantId: String(data.claimantId ?? ""),
    finderId: String(data.finderId ?? ""),
    status: data.status as RecoveryState,
    attemptsUsed: Number(data.attemptsUsed ?? 0),
    questions: Array.isArray(data.questions) ? (data.questions as ChallengeQuestionPublic[]) : [],
    lastConfidenceBand: (data.lastConfidenceBand as StoredClaim["lastConfidenceBand"]) ?? null,
    fraudFlags: Array.isArray(data.fraudFlags) ? (data.fraudFlags as FraudFlag[]) : undefined,
    handover: handoverRaw
      ? {
          venueName: String(handoverRaw.venueName ?? ""),
          venueAddress: String(handoverRaw.venueAddress ?? ""),
          lat: Number(handoverRaw.lat ?? 0),
          lng: Number(handoverRaw.lng ?? 0),
          scheduledWindow: String(handoverRaw.scheduledWindow ?? ""),
          otpExpiresAt: toIso(handoverRaw.otpExpiresAt),
        }
      : null,
    idempotencyKeys: Array.isArray(data.idempotencyKeys) ? (data.idempotencyKeys as string[]) : [],
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function createClaimWithSecrets(params: {
  id: string;
  claim: Omit<StoredClaim, "id" | "createdAt" | "updatedAt">;
  secrets: PrivateClaimSecrets;
}): Promise<StoredClaim> {
  const db = getAdminDb();
  const claimRef = db.collection(CLAIMS_COLLECTION).doc(params.id);
  const secretsRef = claimRef.collection("private").doc("secrets");
  const now = FieldValue.serverTimestamp();
  const nowIso = new Date().toISOString();

  const batch = db.batch();
  batch.set(claimRef, {
    ...params.claim,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(secretsRef, {
    ...params.secrets,
    createdAt: now,
  });
  await batch.commit();

  return {
    id: params.id,
    ...params.claim,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function getClaimById(claimId: string): Promise<StoredClaim | null> {
  const doc = await getAdminDb().collection(CLAIMS_COLLECTION).doc(claimId).get();
  if (!doc.exists) return null;
  const data = doc.data();
  return data ? docToClaim(doc.id, data) : null;
}

export async function getClaimByMatchId(matchId: string): Promise<StoredClaim | null> {
  const snap = await getAdminDb()
    .collection(CLAIMS_COLLECTION)
    .where("matchId", "==", matchId)
    .limit(1)
    .get();
  const doc = snap.docs[0];
  if (!doc) return null;
  return docToClaim(doc.id, doc.data());
}

export async function getPrivateClaimSecrets(claimId: string): Promise<PrivateClaimSecrets | null> {
  const doc = await getAdminDb()
    .collection(CLAIMS_COLLECTION)
    .doc(claimId)
    .collection("private")
    .doc("secrets")
    .get();
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data) return null;
  return {
    expectedAnswers: Array.isArray(data.expectedAnswers)
      ? (data.expectedAnswers as PrivateClaimSecrets["expectedAnswers"])
      : [],
    handoverOtpHash: typeof data.handoverOtpHash === "string" ? data.handoverOtpHash : null,
    encryptedOtpForClaimant:
      typeof data.encryptedOtpForClaimant === "string" ? data.encryptedOtpForClaimant : null,
    attemptHistory: Array.isArray(data.attemptHistory)
      ? (data.attemptHistory as PrivateClaimSecrets["attemptHistory"])
      : [],
  };
}

export async function updateClaimVerification(params: {
  claimId: string;
  status: RecoveryState;
  attemptsUsed: number;
  lastConfidenceBand: StoredClaim["lastConfidenceBand"];
  fraudFlags?: FraudFlag[];
  idempotencyKey?: string;
  attemptRecord: PrivateClaimSecrets["attemptHistory"][number];
}): Promise<void> {
  const db = getAdminDb();
  const claimRef = db.collection(CLAIMS_COLLECTION).doc(params.claimId);
  const secretsRef = claimRef.collection("private").doc("secrets");
  const now = FieldValue.serverTimestamp();

  const batch = db.batch();
  const claimUpdate: Record<string, unknown> = {
    status: params.status,
    attemptsUsed: params.attemptsUsed,
    lastConfidenceBand: params.lastConfidenceBand,
    updatedAt: now,
  };
  if (params.fraudFlags && params.fraudFlags.length > 0) {
    claimUpdate.fraudFlags = params.fraudFlags;
  }
  if (params.idempotencyKey) {
    claimUpdate.idempotencyKeys = FieldValue.arrayUnion(params.idempotencyKey);
  }
  batch.update(claimRef, claimUpdate);
  batch.update(secretsRef, {
    attemptHistory: FieldValue.arrayUnion(params.attemptRecord),
  });
  await batch.commit();
}

export async function updateClaimReviewStatus(params: {
  claimId: string;
  status: RecoveryState;
}): Promise<void> {
  await getAdminDb().collection(CLAIMS_COLLECTION).doc(params.claimId).update({
    status: params.status,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function setClaimHandover(params: {
  claimId: string;
  status: RecoveryState;
  handover: HandoverPublicInfo;
  otpHash: string;
  encryptedOtpForClaimant: string;
}): Promise<void> {
  const db = getAdminDb();
  const claimRef = db.collection(CLAIMS_COLLECTION).doc(params.claimId);
  const secretsRef = claimRef.collection("private").doc("secrets");
  const now = FieldValue.serverTimestamp();

  const batch = db.batch();
  batch.update(claimRef, {
    status: params.status,
    handover: {
      ...params.handover,
      otpExpiresAt: Timestamp.fromDate(new Date(params.handover.otpExpiresAt)),
    },
    updatedAt: now,
  });
  batch.update(secretsRef, {
    handoverOtpHash: params.otpHash,
    encryptedOtpForClaimant: params.encryptedOtpForClaimant,
  });
  await batch.commit();
}

export async function markClaimRecovered(claimId: string): Promise<void> {
  const db = getAdminDb();
  const claimRef = db.collection(CLAIMS_COLLECTION).doc(claimId);
  const secretsRef = claimRef.collection("private").doc("secrets");
  const now = FieldValue.serverTimestamp();

  const batch = db.batch();
  batch.update(claimRef, {
    status: "RECOVERED",
    updatedAt: now,
  });
  batch.update(secretsRef, {
    handoverOtpHash: null,
    encryptedOtpForClaimant: null,
  });
  await batch.commit();
}

export async function appendAgentEvent(
  claimId: string,
  event: Omit<AgentTimelineEvent, "id" | "createdAt">
): Promise<AgentTimelineEvent> {
  const ref = getAdminDb()
    .collection(CLAIMS_COLLECTION)
    .doc(claimId)
    .collection("agentEvents")
    .doc();
  const nowIso = new Date().toISOString();
  await ref.set({
    ...event,
    createdAt: FieldValue.serverTimestamp(),
  });
  return {
    id: ref.id,
    ...event,
    createdAt: nowIso,
  };
}

export async function listAgentEvents(claimId: string): Promise<AgentTimelineEvent[]> {
  const snap = await getAdminDb()
    .collection(CLAIMS_COLLECTION)
    .doc(claimId)
    .collection("agentEvents")
    .orderBy("step", "asc")
    .get();

  return snap.docs.map((doc) => {
    const d = doc.data();
    return {
      id: doc.id,
      step: Number(d.step ?? 0),
      toolName: String(d.toolName ?? ""),
      summary: String(d.summary ?? ""),
      fromState: d.fromState as RecoveryState,
      toState: d.toState as RecoveryState,
      createdAt: toIso(d.createdAt),
    };
  });
}

export async function listClaimsForParticipant(uid: string): Promise<StoredClaim[]> {
  const db = getAdminDb();
  const [asClaimant, asFinder] = await Promise.all([
    db.collection(CLAIMS_COLLECTION).where("claimantId", "==", uid).get(),
    db.collection(CLAIMS_COLLECTION).where("finderId", "==", uid).get(),
  ]);

  const map = new Map<string, StoredClaim>();
  for (const doc of [...asClaimant.docs, ...asFinder.docs]) {
    map.set(doc.id, docToClaim(doc.id, doc.data()));
  }
  return Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
