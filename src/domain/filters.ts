import { MATCHING_CONFIG } from "@/config/matching";
import type { GeoLocation, ItemCategory, ItemType, RecoveryState } from "./schemas";

const EARTH_RADIUS_KM = 6371;
const MATCHABLE_STATES: ReadonlySet<RecoveryState> = new Set([
  "REPORTED",
  "MATCHING",
  "MATCH_FOUND",
]);

export interface FilterableItem {
  id: string;
  type: ItemType;
  category: ItemCategory;
  status: RecoveryState;
  occurredAt: string;
  location: GeoLocation;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(a: GeoLocation, b: GeoLocation): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface TimeFilterResult {
  valid: boolean;
  deltaHours: number;
  reason?: string;
}

/**
 * Checks whether a LOST and FOUND timestamp pair is plausible.
 * An item cannot normally be found before it was lost, except within a small clock/recall tolerance.
 */
export function isPlausibleTimeWindow(lostIso: string, foundIso: string): TimeFilterResult {
  const lostMs = Date.parse(lostIso);
  const foundMs = Date.parse(foundIso);

  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { valid: false, deltaHours: Infinity, reason: "Invalid timestamp." };
  }

  const diffMinutes = (foundMs - lostMs) / 60_000;
  const minAllowedMinutes = -MATCHING_CONFIG.filters.foundBeforeLostToleranceMinutes;
  const maxAllowedMinutes = MATCHING_CONFIG.filters.maxTimeDeltaDays * 24 * 60;

  if (diffMinutes < minAllowedMinutes) {
    return {
      valid: false,
      deltaHours: Math.abs(diffMinutes) / 60,
      reason: "Found timestamp precedes lost timestamp beyond tolerance.",
    };
  }

  if (diffMinutes > maxAllowedMinutes) {
    return {
      valid: false,
      deltaHours: diffMinutes / 60,
      reason: "Time gap exceeds maximum matching window.",
    };
  }

  return {
    valid: true,
    deltaHours: Math.max(0, diffMinutes / 60),
  };
}

export interface CandidateFilterResult {
  passed: boolean;
  distanceKm: number;
  deltaHours: number;
  reason?: string;
}

/**
 * Stage 1 deterministic filter: opposite type, category, active state, distance, and time window.
 */
export function evaluateStage1Candidate(
  source: FilterableItem,
  candidate: FilterableItem
): CandidateFilterResult {
  if (source.id === candidate.id) {
    return { passed: false, distanceKm: 0, deltaHours: 0, reason: "Same item." };
  }
  if (source.type === candidate.type) {
    return { passed: false, distanceKm: 0, deltaHours: 0, reason: "Same report type." };
  }
  if (source.category !== candidate.category) {
    return { passed: false, distanceKm: 0, deltaHours: 0, reason: "Category mismatch." };
  }
  if (!MATCHABLE_STATES.has(candidate.status)) {
    return { passed: false, distanceKm: 0, deltaHours: 0, reason: "Candidate not active." };
  }

  const distanceKm = haversineDistanceKm(source.location, candidate.location);
  if (distanceKm > MATCHING_CONFIG.filters.maxDistanceKm) {
    return {
      passed: false,
      distanceKm,
      deltaHours: 0,
      reason: "Exceeds max distance radius.",
    };
  }

  const lostIso = source.type === "LOST" ? source.occurredAt : candidate.occurredAt;
  const foundIso = source.type === "FOUND" ? source.occurredAt : candidate.occurredAt;
  const timeCheck = isPlausibleTimeWindow(lostIso, foundIso);

  if (!timeCheck.valid) {
    return {
      passed: false,
      distanceKm,
      deltaHours: timeCheck.deltaHours,
      reason: timeCheck.reason,
    };
  }

  return {
    passed: true,
    distanceKm,
    deltaHours: timeCheck.deltaHours,
  };
}
