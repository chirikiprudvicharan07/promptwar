import { MATCHING_CONFIG } from "@/config/matching";
import { haversineDistanceKm, isPlausibleTimeWindow } from "./filters";
import { computeLocationScore } from "./scoring";
import type { GeoLocation, RouteStop } from "./schemas";

export interface RouteMatchAssessment {
  distanceKm: number;
  deltaHours: number;
  locationScore: number;
  bestZoneLabel: string;
  bestStopOrder: number;
}

/**
 * Computes minimum distance in km from point P to segment A->B using local equirectangular
 * projection around segment midpoint (accurate for city/regional distances, zero AI calls).
 */
export function distancePointToSegmentKm(
  point: GeoLocation,
  segA: GeoLocation,
  segB: GeoLocation
): number {
  const meanLatRad = (((segA.lat + segB.lat) / 2) * Math.PI) / 180;
  const kmPerDegLat = 111.32;
  const kmPerDegLng = 111.32 * Math.cos(meanLatRad);

  const ax = segA.lng * kmPerDegLng;
  const ay = segA.lat * kmPerDegLat;
  const bx = segB.lng * kmPerDegLng;
  const by = segB.lat * kmPerDegLat;
  const px = point.lng * kmPerDegLng;
  const py = point.lat * kmPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq < 1e-9) {
    return haversineDistanceKm(point, segA);
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projLat = segA.lat + t * (segB.lat - segA.lat);
  const projLng = segA.lng + t * (segB.lng - segA.lng);

  return haversineDistanceKm(point, { lat: projLat, lng: projLng, label: "segment" });
}

/**
 * Scores a found item against an owner's ordered journey stops & path segments,
 * identifying the most likely drop zone purely in TypeScript code.
 */
export function scoreLocationAlongRoute(
  candidateLoc: GeoLocation,
  foundIso: string,
  routeStops: readonly RouteStop[]
): RouteMatchAssessment | null {
  if (routeStops.length === 0) return null;

  const ordered = [...routeStops].sort((a, b) => a.order - b.order);
  let best: RouteMatchAssessment | null = null;
  let bestCombinedScore = -1;

  // Evaluate individual stops
  for (const stop of ordered) {
    const timeCheck = isPlausibleTimeWindow(stop.visitedAt, foundIso);
    if (!timeCheck.valid) continue;

    const dist = haversineDistanceKm(candidateLoc, {
      lat: stop.lat,
      lng: stop.lng,
      label: stop.label,
    });
    const locScore = computeLocationScore(dist);
    if (locScore > bestCombinedScore) {
      bestCombinedScore = locScore;
      best = {
        distanceKm: Number(dist.toFixed(3)),
        deltaHours: Number(timeCheck.deltaHours.toFixed(2)),
        locationScore: locScore,
        bestZoneLabel: `Near Stop ${stop.order}: ${stop.label}`,
        bestStopOrder: stop.order,
      };
    }
  }

  // Evaluate path segments between consecutive stops
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i]!;
    const b = ordered[i + 1]!;
    const timeCheck = isPlausibleTimeWindow(a.visitedAt, foundIso);
    if (!timeCheck.valid) continue;

    const segDist = distancePointToSegmentKm(
      candidateLoc,
      { lat: a.lat, lng: a.lng, label: a.label },
      { lat: b.lat, lng: b.lng, label: b.label }
    );
    const locScore = computeLocationScore(segDist);
    // Prefer direct stop match on exact ties; segment wins when strictly closer
    if (locScore > bestCombinedScore + 0.01) {
      bestCombinedScore = locScore;
      best = {
        distanceKm: Number(segDist.toFixed(3)),
        deltaHours: Number(timeCheck.deltaHours.toFixed(2)),
        locationScore: locScore,
        bestZoneLabel: `Along route between Stop ${a.order} (${a.label}) and Stop ${b.order} (${b.label})`,
        bestStopOrder: a.order,
      };
    }
  }

  if (best && best.distanceKm <= MATCHING_CONFIG.filters.maxDistanceKm) {
    return best;
  }
  return best;
}

/**
 * Summarizes the top drop zone across a collection of matched route assessments.
 */
export function highlightMostLikelyDropZone(
  assessments: readonly RouteMatchAssessment[]
): string | null {
  if (assessments.length === 0) return null;
  const sorted = [...assessments].sort((a, b) => b.locationScore - a.locationScore);
  return sorted[0]?.bestZoneLabel ?? null;
}
