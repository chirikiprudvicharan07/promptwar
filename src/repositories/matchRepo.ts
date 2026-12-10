import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "./firebaseAdmin";
import type { MatchScoreBreakdown } from "@/domain/scoring";

export type MatchStatus = "OPEN" | "CLAIMED" | "DISMISSED";

export interface StoredMatch {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostOwnerId: string;
  foundOwnerId: string;
  scores: MatchScoreBreakdown;
  attributeOverlap: string[];
  attributeConflicts: string[];
  explanation: string;
  distanceKm: number;
  deltaHours: number;
  likelyDropZone?: string | null;
  status: MatchStatus;
  createdAt: string;
  updatedAt: string;
}

const MATCHES_COLLECTION = "matches";

export function buildMatchId(lostItemId: string, foundItemId: string): string {
  return `${lostItemId}_${foundItemId}`;
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

function docToMatch(id: string, data: FirebaseFirestore.DocumentData): StoredMatch {
  return {
    id,
    lostItemId: String(data.lostItemId ?? ""),
    foundItemId: String(data.foundItemId ?? ""),
    lostOwnerId: String(data.lostOwnerId ?? ""),
    foundOwnerId: String(data.foundOwnerId ?? ""),
    scores: data.scores as MatchScoreBreakdown,
    attributeOverlap: Array.isArray(data.attributeOverlap)
      ? (data.attributeOverlap as string[])
      : [],
    attributeConflicts: Array.isArray(data.attributeConflicts)
      ? (data.attributeConflicts as string[])
      : [],
    explanation: String(data.explanation ?? ""),
    distanceKm: Number(data.distanceKm ?? 0),
    deltaHours: Number(data.deltaHours ?? 0),
    likelyDropZone: typeof data.likelyDropZone === "string" ? data.likelyDropZone : null,
    status: (data.status as MatchStatus) ?? "OPEN",
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function upsertMatch(
  match: Omit<StoredMatch, "id" | "createdAt" | "updatedAt">
): Promise<StoredMatch> {
  const id = buildMatchId(match.lostItemId, match.foundItemId);
  const ref = getAdminDb().collection(MATCHES_COLLECTION).doc(id);
  const existing = await ref.get();
  const now = FieldValue.serverTimestamp();
  const nowIso = new Date().toISOString();

  if (existing.exists) {
    await ref.update({
      scores: match.scores,
      attributeOverlap: match.attributeOverlap,
      attributeConflicts: match.attributeConflicts,
      explanation: match.explanation,
      distanceKm: match.distanceKm,
      deltaHours: match.deltaHours,
      updatedAt: now,
    });
    const current = existing.data() ?? {};
    return {
      id,
      ...match,
      status: (current.status as MatchStatus) ?? match.status,
      createdAt: toIso(current.createdAt),
      updatedAt: nowIso,
    };
  }

  await ref.set({
    ...match,
    createdAt: now,
    updatedAt: now,
  });

  return {
    id,
    ...match,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function getMatchById(matchId: string): Promise<StoredMatch | null> {
  const doc = await getAdminDb().collection(MATCHES_COLLECTION).doc(matchId).get();
  if (!doc.exists) return null;
  const data = doc.data();
  return data ? docToMatch(doc.id, data) : null;
}

export async function listMatchesForItem(itemId: string): Promise<StoredMatch[]> {
  const db = getAdminDb();
  const [asLost, asFound] = await Promise.all([
    db.collection(MATCHES_COLLECTION).where("lostItemId", "==", itemId).get(),
    db.collection(MATCHES_COLLECTION).where("foundItemId", "==", itemId).get(),
  ]);

  const map = new Map<string, StoredMatch>();
  for (const doc of [...asLost.docs, ...asFound.docs]) {
    map.set(doc.id, docToMatch(doc.id, doc.data()));
  }

  return Array.from(map.values()).sort((a, b) => b.scores.total - a.scores.total);
}

export async function updateMatchStatus(matchId: string, status: MatchStatus): Promise<void> {
  await getAdminDb().collection(MATCHES_COLLECTION).doc(matchId).update({
    status,
    updatedAt: FieldValue.serverTimestamp(),
  });
}
