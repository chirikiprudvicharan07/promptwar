import { getSupabaseAdminClient } from "./supabaseClients";
import { throwIfSupabaseError } from "./supabaseResult";
import type { RecoveryState } from "@/domain/schemas";
import type { FraudFlag } from "@/domain/fraudShield";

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

type ClaimRow = Record<string, unknown>;

function arrayOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function toClaim(row: ClaimRow): StoredClaim {
  const handover = row.handover as Record<string, unknown> | null;
  return {
    id: String(row.id),
    matchId: String(row.match_id ?? ""),
    lostItemId: String(row.lost_item_id ?? ""),
    foundItemId: String(row.found_item_id ?? ""),
    claimantId: String(row.claimant_id ?? ""),
    finderId: String(row.finder_id ?? ""),
    status: row.status as RecoveryState,
    attemptsUsed: Number(row.attempts_used ?? 0),
    questions: arrayOf<ChallengeQuestionPublic>(row.questions),
    lastConfidenceBand: (row.last_confidence_band as StoredClaim["lastConfidenceBand"]) ?? null,
    fraudFlags: arrayOf<FraudFlag>(row.fraud_flags),
    handover: handover
      ? {
          venueName: String(handover.venueName ?? ""),
          venueAddress: String(handover.venueAddress ?? ""),
          lat: Number(handover.lat ?? 0),
          lng: Number(handover.lng ?? 0),
          scheduledWindow: String(handover.scheduledWindow ?? ""),
          otpExpiresAt: String(handover.otpExpiresAt ?? ""),
        }
      : null,
    idempotencyKeys: arrayOf<string>(row.idempotency_keys),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function createClaimWithSecrets(params: {
  id: string;
  claim: Omit<StoredClaim, "id" | "createdAt" | "updatedAt">;
  secrets: PrivateClaimSecrets;
}): Promise<StoredClaim> {
  const { error } = await getSupabaseAdminClient().rpc("create_claim_with_secrets", {
    p_claim_id: params.id,
    p_claim: params.claim,
    p_secrets: params.secrets,
  });
  throwIfSupabaseError(error, "claim creation");
  const now = new Date().toISOString();
  return { id: params.id, ...params.claim, createdAt: now, updatedAt: now };
}

export async function getClaimById(claimId: string): Promise<StoredClaim | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("claims")
    .select("*")
    .eq("id", claimId)
    .maybeSingle();
  throwIfSupabaseError(error, "claim lookup");
  return data ? toClaim(data as ClaimRow) : null;
}

export async function getClaimByMatchId(matchId: string): Promise<StoredClaim | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("claims")
    .select("*")
    .eq("match_id", matchId)
    .limit(1)
    .maybeSingle();
  throwIfSupabaseError(error, "claim lookup by match");
  return data ? toClaim(data as ClaimRow) : null;
}

export async function getPrivateClaimSecrets(claimId: string): Promise<PrivateClaimSecrets | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("private_claim_secrets")
    .select("*")
    .eq("claim_id", claimId)
    .maybeSingle();
  throwIfSupabaseError(error, "private claim lookup");
  if (!data) return null;
  const row = data as ClaimRow;
  return {
    expectedAnswers: arrayOf(row.expected_answers),
    handoverOtpHash: typeof row.handover_otp_hash === "string" ? row.handover_otp_hash : null,
    encryptedOtpForClaimant:
      typeof row.encrypted_otp_for_claimant === "string" ? row.encrypted_otp_for_claimant : null,
    attemptHistory: arrayOf(row.attempt_history),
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
  const { error } = await getSupabaseAdminClient().rpc("update_claim_verification", {
    p_claim_id: params.claimId,
    p_status: params.status,
    p_attempts_used: params.attemptsUsed,
    p_confidence_band: params.lastConfidenceBand,
    p_fraud_flags: params.fraudFlags ?? [],
    p_idempotency_key: params.idempotencyKey ?? null,
    p_attempt_record: params.attemptRecord,
  });
  throwIfSupabaseError(error, "claim verification update");
}

export async function updateClaimReviewStatus(params: {
  claimId: string;
  status: RecoveryState;
}): Promise<void> {
  const { error } = await getSupabaseAdminClient().rpc("update_claim_review_status", {
    p_claim_id: params.claimId,
    p_status: params.status,
  });
  throwIfSupabaseError(error, "claim review update");
}

export async function setClaimHandover(params: {
  claimId: string;
  status: RecoveryState;
  handover: HandoverPublicInfo;
  otpHash: string;
  encryptedOtpForClaimant: string;
}): Promise<void> {
  const { error } = await getSupabaseAdminClient().rpc("set_claim_handover", {
    p_claim_id: params.claimId,
    p_status: params.status,
    p_handover: params.handover,
    p_otp_hash: params.otpHash,
    p_encrypted_otp: params.encryptedOtpForClaimant,
  });
  throwIfSupabaseError(error, "handover scheduling");
}

export async function markClaimRecovered(claimId: string): Promise<void> {
  const { error } = await getSupabaseAdminClient().rpc("mark_claim_recovered", {
    p_claim_id: claimId,
  });
  throwIfSupabaseError(error, "claim recovery update");
}

export async function appendAgentEvent(
  claimId: string,
  event: Omit<AgentTimelineEvent, "id" | "createdAt">
): Promise<AgentTimelineEvent> {
  const { data, error } = await getSupabaseAdminClient()
    .from("agent_events")
    .insert({
      claim_id: claimId,
      step: event.step,
      tool_name: event.toolName,
      summary: event.summary,
      from_state: event.fromState,
      to_state: event.toState,
    })
    .select("*")
    .single();
  throwIfSupabaseError(error, "agent event creation");
  const row = data as ClaimRow;
  return {
    id: String(row.id),
    ...event,
    createdAt: String(row.created_at),
  };
}

export async function listAgentEvents(claimId: string): Promise<AgentTimelineEvent[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("agent_events")
    .select("*")
    .eq("claim_id", claimId)
    .order("step", { ascending: true });
  throwIfSupabaseError(error, "agent event listing");
  return ((data ?? []) as ClaimRow[]).map((row) => ({
    id: String(row.id),
    step: Number(row.step ?? 0),
    toolName: String(row.tool_name ?? ""),
    summary: String(row.summary ?? ""),
    fromState: row.from_state as RecoveryState,
    toState: row.to_state as RecoveryState,
    createdAt: String(row.created_at),
  }));
}

export async function listClaimsForParticipant(uid: string): Promise<StoredClaim[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("claims")
    .select("*")
    .or(`claimant_id.eq.${uid},finder_id.eq.${uid}`)
    .order("updated_at", { ascending: false });
  throwIfSupabaseError(error, "participant claim listing");
  return ((data ?? []) as ClaimRow[]).map(toClaim);
}
