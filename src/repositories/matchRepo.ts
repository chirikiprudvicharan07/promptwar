import { getSupabaseAdminClient } from "./supabaseClients";
import { throwIfSupabaseError } from "./supabaseResult";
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

type MatchRow = Record<string, unknown>;

export function buildMatchId(lostItemId: string, foundItemId: string): string {
  return `${lostItemId}_${foundItemId}`;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function toMatch(row: MatchRow): StoredMatch {
  return {
    id: String(row.id),
    lostItemId: String(row.lost_item_id ?? ""),
    foundItemId: String(row.found_item_id ?? ""),
    lostOwnerId: String(row.lost_owner_id ?? ""),
    foundOwnerId: String(row.found_owner_id ?? ""),
    scores: row.scores as MatchScoreBreakdown,
    attributeOverlap: stringArray(row.attribute_overlap),
    attributeConflicts: stringArray(row.attribute_conflicts),
    explanation: String(row.explanation ?? ""),
    distanceKm: Number(row.distance_km ?? 0),
    deltaHours: Number(row.delta_hours ?? 0),
    likelyDropZone: typeof row.likely_drop_zone === "string" ? row.likely_drop_zone : null,
    status: (row.status as MatchStatus) ?? "OPEN",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function upsertMatch(
  match: Omit<StoredMatch, "id" | "createdAt" | "updatedAt">
): Promise<StoredMatch> {
  const id = buildMatchId(match.lostItemId, match.foundItemId);
  const { data, error } = await getSupabaseAdminClient()
    .rpc("upsert_match", {
      p_match: {
        id,
        ...match,
      },
    })
    .single();
  throwIfSupabaseError(error, "match upsert");
  return toMatch(data as MatchRow);
}

export async function getMatchById(matchId: string): Promise<StoredMatch | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("matches")
    .select("*")
    .eq("id", matchId)
    .maybeSingle();
  throwIfSupabaseError(error, "match lookup");
  return data ? toMatch(data as MatchRow) : null;
}

export async function listMatchesForItem(itemId: string): Promise<StoredMatch[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("matches")
    .select("*")
    .or(`lost_item_id.eq.${itemId},found_item_id.eq.${itemId}`);
  throwIfSupabaseError(error, "item match listing");
  return ((data ?? []) as MatchRow[]).map(toMatch).sort((a, b) => b.scores.total - a.scores.total);
}

export async function updateMatchStatus(matchId: string, status: MatchStatus): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from("matches")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", matchId);
  throwIfSupabaseError(error, "match status update");
}
