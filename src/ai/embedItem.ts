import { getServerEnv } from "@/config/env";
import { ExternalServiceError } from "@/domain/errors";
import type { GeminiExtraction, ItemType } from "@/domain/schemas";
import { getGeminiClient, runWithTimeoutAndRetry } from "./client";

export interface EmbedItemInput {
  type: ItemType;
  title: string;
  description: string;
  extraction: GeminiExtraction;
  imageBytes?: Buffer;
  imageMimeType?: string;
}

/**
 * Builds deterministic canonical text for semantic matching across LOST and FOUND items.
 */
export function buildCanonicalEmbeddingText(input: EmbedItemInput): string {
  return [
    `category: ${input.extraction.category}`,
    `brand: ${input.extraction.brand ?? "unknown"}`,
    `colour: ${input.extraction.colour ?? "unknown"}`,
    `title: ${input.title}`,
    `summary: ${input.extraction.publicSummary}`,
    `marks: ${input.extraction.distinguishingMarks.join(", ") || "none"}`,
    `description: ${input.description}`,
  ].join(" | ");
}

/**
 * Generates a 768-dimension normalized embedding using gemini-embedding-2.
 * When a photo is provided, includes the image alongside text in a unified multimodal vector.
 */
export async function embedItemWithGemini(input: EmbedItemInput): Promise<number[]> {
  const env = getServerEnv();
  const ai = getGeminiClient();
  const canonicalText = buildCanonicalEmbeddingText(input);

  const contents: string | Array<string | { inlineData: { data: string; mimeType: string } }> =
    input.imageBytes && input.imageMimeType
      ? [
          canonicalText,
          {
            inlineData: {
              data: input.imageBytes.toString("base64"),
              mimeType: input.imageMimeType,
            },
          },
        ]
      : `task: sentence similarity | query: ${canonicalText}`;

  const response = await runWithTimeoutAndRetry("embedItem", () =>
    ai.models.embedContent({
      model: env.GEMINI_EMBEDDING_MODEL,
      contents,
      config: {
        outputDimensionality: env.GEMINI_EMBEDDING_DIMENSIONS,
      },
    })
  );

  const values = response.embeddings?.[0]?.values;
  if (!values || values.length !== env.GEMINI_EMBEDDING_DIMENSIONS) {
    throw new ExternalServiceError(
      "Gemini",
      `Expected ${env.GEMINI_EMBEDDING_DIMENSIONS}-dim embedding, got ${values?.length ?? 0}.`
    );
  }

  return values;
}
