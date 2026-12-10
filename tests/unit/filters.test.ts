import { describe, expect, it } from "vitest";
import {
  evaluateStage1Candidate,
  haversineDistanceKm,
  isPlausibleTimeWindow,
  type FilterableItem,
} from "@/domain/filters";

const baseLost: FilterableItem = {
  id: "lost-1",
  type: "LOST",
  category: "WALLET_ID",
  status: "REPORTED",
  occurredAt: "2026-12-08T10:00:00Z",
  location: { lat: 37.7897, lng: -122.4014, label: "Central Transit Hub" },
};

const baseFound: FilterableItem = {
  id: "found-1",
  type: "FOUND",
  category: "WALLET_ID",
  status: "REPORTED",
  occurredAt: "2026-12-08T12:30:00Z",
  location: { lat: 37.791, lng: -122.402, label: "Transit Hub Exit" },
};

describe("Stage 1 deterministic filters", () => {
  it("computes accurate Haversine distances", () => {
    const samePoint = haversineDistanceKm(baseLost.location, baseLost.location);
    expect(samePoint).toBe(0);
    const nearby = haversineDistanceKm(baseLost.location, baseFound.location);
    expect(nearby).toBeGreaterThan(0.1);
    expect(nearby).toBeLessThan(0.5);
  });

  it("allows found-before-lost within 120-minute tolerance and blocks older found timestamps", () => {
    expect(isPlausibleTimeWindow("2026-12-08T10:00:00Z", "2026-12-08T09:15:00Z").valid).toBe(true);
    expect(isPlausibleTimeWindow("2026-12-08T10:00:00Z", "2026-12-08T06:00:00Z").valid).toBe(false);
  });

  it("passes plausible opposite-type same-category nearby candidates", () => {
    const res = evaluateStage1Candidate(baseLost, baseFound);
    expect(res.passed).toBe(true);
    expect(res.deltaHours).toBeCloseTo(2.5, 1);
  });

  it("rejects mismatched categories, far locations, and recovered items", () => {
    expect(evaluateStage1Candidate(baseLost, { ...baseFound, category: "KEYS" }).passed).toBe(
      false
    );
    expect(evaluateStage1Candidate(baseLost, { ...baseFound, status: "RECOVERED" }).passed).toBe(
      false
    );
    expect(
      evaluateStage1Candidate(baseLost, {
        ...baseFound,
        location: { lat: 34.0522, lng: -118.2437, label: "Los Angeles" },
      }).passed
    ).toBe(false);
  });
});
