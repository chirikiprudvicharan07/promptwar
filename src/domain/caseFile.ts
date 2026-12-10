import type { PublicItemView, RecoveryState } from "./schemas";
import type { StoredMatch } from "@/repositories/matchRepo";
import type { AgentTimelineEvent, StoredClaim } from "@/repositories/claimRepo";

export interface CaseFileTimelineEntry {
  timestamp: string;
  label: string;
  detail: string;
  actor: "OWNER" | "FINDER" | "SYSTEM" | "AGENT";
}

export interface DetectiveCaseFile {
  matchId: string;
  status: RecoveryState;
  scores: StoredMatch["scores"];
  distanceKm: number;
  deltaHours: number;
  evidenceFor: string[];
  evidenceAgainst: string[];
  missingClues: string[];
  timeline: CaseFileTimelineEntry[];
  lostSummary: {
    id: string;
    title: string;
    category: string;
    occurredAt: string;
    locationLabel: string;
    publicSummary: string;
    brand: string | null;
    colour: string | null;
    hasPhoto: boolean;
  };
  foundSummary: {
    id: string;
    title: string;
    category: string;
    occurredAt: string;
    locationLabel: string;
    publicSummary: string;
    brand: string | null;
    colour: string | null;
    hasPhoto: boolean;
  };
  claimId: string | null;
}

/**
 * Pure deterministic builder for the Detective Case File.
 * Uses strictly stored match, public item views, and claim/agent timeline records—
 * never free-form AI text and never hidden verification details.
 */
export function buildDetectiveCaseFile(params: {
  match: StoredMatch;
  lostItem: PublicItemView;
  foundItem: PublicItemView;
  claim?: StoredClaim | null;
  agentEvents?: AgentTimelineEvent[];
}): DetectiveCaseFile {
  const { match, lostItem, foundItem, claim = null, agentEvents = [] } = params;

  const evidenceFor: string[] = [...match.attributeOverlap];
  if (match.scores.semantic >= 0.75) {
    evidenceFor.push(
      `High semantic alignment (${Math.round(match.scores.semantic * 100)}%) across extracted descriptions.`
    );
  }
  if (match.distanceKm <= 0.5) {
    evidenceFor.push(`Close geographic proximity (${match.distanceKm} km apart).`);
  }
  if (match.deltaHours <= 6) {
    evidenceFor.push(`Found ${match.deltaHours}h after reported loss.`);
  }

  const evidenceAgainst: string[] = [...match.attributeConflicts];
  if (match.distanceKm > 5) {
    evidenceAgainst.push(`Reported ${match.distanceKm} km apart.`);
  }
  if (match.deltaHours > 72) {
    evidenceAgainst.push(`Large elapsed window (${match.deltaHours}h between reports).`);
  }

  const missingClues: string[] = [];
  if (match.scores.visual === null) {
    missingClues.push(
      "No visual photo comparison score (at least one report lacks a photo; weights re-normalized)."
    );
  }
  if (!lostItem.publicAttributes.brand || !foundItem.publicAttributes.brand) {
    missingClues.push("Brand not confirmed on both reports.");
  }
  if (!lostItem.publicAttributes.colour || !foundItem.publicAttributes.colour) {
    missingClues.push("Colour not confirmed on both reports.");
  }
  if (!claim) {
    missingClues.push("Ownership verification challenge not yet initiated.");
  } else if (
    claim.status !== "VERIFIED" &&
    claim.status !== "HANDOVER_SCHEDULED" &&
    claim.status !== "RECOVERED"
  ) {
    missingClues.push(
      `Ownership verification currently in state ${claim.status} (${claim.attemptsUsed} attempt(s) used).`
    );
  }

  const timeline: CaseFileTimelineEntry[] = [
    {
      timestamp: lostItem.occurredAt,
      label: "Item Reported Lost",
      detail: `${lostItem.title} at ${lostItem.location.label}`,
      actor: "OWNER",
    },
    {
      timestamp: foundItem.occurredAt,
      label: "Candidate Item Found",
      detail: `${foundItem.title} at ${foundItem.location.label}`,
      actor: "FINDER",
    },
    {
      timestamp: match.createdAt,
      label: "Staged Match Computed",
      detail: `Total confidence ${Math.round(match.scores.total * 100)}% (${match.distanceKm} km, ${match.deltaHours}h apart).`,
      actor: "SYSTEM",
    },
  ];

  for (const ev of agentEvents) {
    timeline.push({
      timestamp: ev.createdAt,
      label: `Agent Step ${ev.step}: ${ev.toolName}`,
      detail: `${ev.summary} (${ev.fromState} -> ${ev.toState})`,
      actor: "AGENT",
    });
  }

  timeline.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const status: RecoveryState = claim?.status ?? lostItem.status;

  return {
    matchId: match.id,
    status,
    scores: match.scores,
    distanceKm: match.distanceKm,
    deltaHours: match.deltaHours,
    evidenceFor: Array.from(new Set(evidenceFor)),
    evidenceAgainst: Array.from(new Set(evidenceAgainst)),
    missingClues,
    timeline,
    lostSummary: {
      id: lostItem.id,
      title: lostItem.title,
      category: lostItem.category,
      occurredAt: lostItem.occurredAt,
      locationLabel: lostItem.location.label,
      publicSummary: lostItem.publicAttributes.publicSummary,
      brand: lostItem.publicAttributes.brand,
      colour: lostItem.publicAttributes.colour,
      hasPhoto: Boolean(lostItem.photo?.hasPhoto),
    },
    foundSummary: {
      id: foundItem.id,
      title: foundItem.title,
      category: foundItem.category,
      occurredAt: foundItem.occurredAt,
      locationLabel: foundItem.location.label,
      publicSummary: foundItem.publicAttributes.publicSummary,
      brand: foundItem.publicAttributes.brand,
      colour: foundItem.publicAttributes.colour,
      hasPhoto: Boolean(foundItem.photo?.hasPhoto),
    },
    claimId: claim?.id ?? null,
  };
}
