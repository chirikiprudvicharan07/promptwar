import { GoogleGenAI } from "@google/genai";
import { requireGeminiApiKey } from "@/config/env";
import { MATCHING_CONFIG } from "@/config/matching";
import { ExternalServiceError } from "@/domain/errors";

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!cachedClient) {
    const apiKey = requireGeminiApiKey();
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

export async function runWithTimeoutAndRetry<T>(
  operationName: string,
  fn: () => Promise<T>,
  timeoutMs = MATCHING_CONFIG.agent.callTimeoutMs,
  maxRetries = MATCHING_CONFIG.agent.maxRetries
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await Promise.race([
        fn(),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`${operationName} timed out after ${timeoutMs}ms`)),
            timeoutMs
          )
        ),
      ]);
      return result;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const backoffMs = 250 * 2 ** attempt;
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }
  }

  const msg = lastError instanceof Error ? lastError.message : "Unknown Gemini API error";
  throw new ExternalServiceError("Gemini", `${operationName} failed: ${msg}`);
}
