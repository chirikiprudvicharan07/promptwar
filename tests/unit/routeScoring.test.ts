import { describe, expect, it } from "vitest";
import {
  distancePointToSegmentKm,
  highlightMostLikelyDropZone,
  scoreLocationAlongRoute,
} from "@/domain/routeScoring";
import type { RouteStop } from "@/domain/schemas";

const stops: RouteStop[] = [
  {
    order: 1,
    label: "Civic Library",
    lat: 37.7786,
    lng: -122.4159,
    visitedAt: "2026-12-09T09:00:00Z",
  },
  {
    order: 2,
    label: "Central Transit Hub",
    lat: 37.7897,
    lng: -122.4014,
    visitedAt: "2026-12-09T10:00:00Z",
  },
  {
    order: 3,
    label: "Waterfront Ferry Terminal",
    lat: 37.7955,
    lng: -122.3937,
    visitedAt: "2026-12-09T11:30:00Z",
  },
];

describe("route-aware journey scoring", () => {
  it("computes point-to-segment distance accurately for mid-route drop points", () => {
    const midpoint = {
      lat: (37.7786 + 37.7897) / 2,
      lng: (-122.4159 - 122.4014) / 2,
      label: "Midway Street",
    };
    const segDist = distancePointToSegmentKm(
      midpoint,
      { lat: stops[0]!.lat, lng: stops[0]!.lng, label: stops[0]!.label },
      { lat: stops[1]!.lat, lng: stops[1]!.lng, label: stops[1]!.label }
    );
    expect(segDist).toBeLessThan(0.05);
  });

  it("scores along route segments and highlights the most likely drop zone", () => {
    const midwayFound = {
      lat: (37.7786 + 37.7897) / 2,
      lng: (-122.4159 - 122.4014) / 2,
      label: "Market St Crosswalk",
    };
    const assessment = scoreLocationAlongRoute(midwayFound, "2026-12-09T10:30:00Z", stops);
    expect(assessment).not.toBeNull();
    expect(assessment!.distanceKm).toBeLessThan(0.1);
    expect(assessment!.bestZoneLabel).toContain("Along route between Stop 1");
    expect(highlightMostLikelyDropZone([assessment!])).toContain("Stop 1");
  });

  it("respects stop visit timestamps so later stops visited after found time are excluded", () => {
    // Item found at 09:30 -> could only have been dropped at Stop 1 (09:00), not Stop 3 (11:30)
    // Wait: 11:30 vs 09:30 is 120 mins (at tolerance boundary); test 13:00 visit time vs 09:30 found
    const lateStops: RouteStop[] = [
      stops[0]!,
      { ...stops[2]!, order: 2, visitedAt: "2026-12-09T15:00:00Z" },
    ];
    const nearLateStop = {
      lat: 37.7955,
      lng: -122.3937,
      label: "Ferry Terminal",
    };
    const assessment = scoreLocationAlongRoute(nearLateStop, "2026-12-09T09:30:00Z", lateStops);
    expect(assessment?.bestStopOrder).toBe(1);
  });

  it("returns null for empty route stops", () => {
    expect(
      scoreLocationAlongRoute({ lat: 37.78, lng: -122.4, label: "X" }, "2026-12-09T10:00:00Z", [])
    ).toBeNull();
  });
});
