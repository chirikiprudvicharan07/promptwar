import { RateLimitError } from "@/domain/errors";

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

export interface RateLimitRule {
  maxRequests: number;
  windowMs: number;
}

export const RATE_LIMIT_RULES = {
  aiExtract: { maxRequests: 15, windowMs: 60_000 },
  aiMatch: { maxRequests: 20, windowMs: 60_000 },
  verifyClaim: { maxRequests: 8, windowMs: 60_000 },
  upload: { maxRequests: 20, windowMs: 60_000 },
  voiceReport: { maxRequests: 10, windowMs: 60_000 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Sliding-window per-user rate limiter for AI, upload, and verification endpoints.
 */
export function enforceRateLimit(
  scope: keyof typeof RATE_LIMIT_RULES,
  actorKey: string,
  nowMs = Date.now()
): void {
  const rule = RATE_LIMIT_RULES[scope];
  const key = `${scope}:${actorKey}`;
  const bucket = buckets.get(key) ?? { timestamps: [] };

  const cutoff = nowMs - rule.windowMs;
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

  if (bucket.timestamps.length >= rule.maxRequests) {
    const oldest = bucket.timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - nowMs) / 1000));
    buckets.set(key, bucket);
    throw new RateLimitError(retryAfterSeconds);
  }

  bucket.timestamps.push(nowMs);
  buckets.set(key, bucket);
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}
