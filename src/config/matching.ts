/**
 * Centralized matching weights, filter tolerances, verification thresholds,
 * and agent guardrails. All scoring and pipeline decisions read from here.
 */
export const MATCHING_CONFIG = {
  /** Base weights when both LOST and FOUND items have photos */
  weightsWithPhoto: {
    semantic: 0.35,
    visual: 0.3,
    location: 0.2,
    time: 0.15,
  },
  /** Stage 1 deterministic pre-filter limits */
  filters: {
    /** Maximum distance between lost and found coordinates in kilometers */
    maxDistanceKm: 25,
    /**
     * An item cannot normally be found before it was lost; allow a small clock /
     * recall tolerance (in minutes) before the reported lost timestamp.
     */
    foundBeforeLostToleranceMinutes: 120,
    /** Maximum days elapsed between lost and found reports */
    maxTimeDeltaDays: 45,
    /** Ideal full-score location radius (km) and full decay radius (km) */
    locationFullScoreKm: 0.25,
    locationDecayKm: 25,
    /** Time decay half-life in hours */
    timeDecayHours: 72,
  },
  /** Stage 2 & Stage 3 cost controls */
  pipeline: {
    vectorSearchLimit: 25,
    geminiTopK: 5,
    minTotalScoreToPersist: 0.45,
    highConfidenceThreshold: 0.78,
  },
  /** Ownership verification bounds */
  verification: {
    maxAttempts: 3,
    autoApproveThreshold: 0.78,
    humanReviewThreshold: 0.45,
    minChallengeQuestions: 2,
    maxChallengeQuestions: 3,
  },
  /** Recovery agent limits */
  agent: {
    maxSteps: 8,
    callTimeoutMs: 15_000,
    maxRetries: 2,
  },
  /** Upload & rate-limit constraints */
  uploads: {
    maxBytes: 5 * 1024 * 1024, // 5 MB
    maxImageDimensionPx: 1600,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] as const,
  },
} as const;
