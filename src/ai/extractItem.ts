import { z } from "zod";
import { getServerEnv } from "@/config/env";
import {
  geminiExtractionSchema,
  type GeminiExtraction,
  type ItemCategory,
  type ItemType,
} from "@/domain/schemas";
import { ExternalServiceError } from "@/domain/errors";
import { getGeminiClient, runWithTimeoutAndRetry } from "./client";
import { PROMPT_INJECTION_SYSTEM_GUARD, wrapUntrustedText } from "./promptSafety";

export interface ExtractItemInput {
  type: ItemType;
  reportedCategory: ItemCategory;
  title: string;
  description: string;
  locationLabel: string;
  imageBytes?: Buffer;
  imageMimeType?: string;
}

export async function extractItemWithGemini(input: ExtractItemInput): Promise<GeminiExtraction> {
  const env = getServerEnv();
  const ai = getGeminiClient();

  const textPrompt = [
    PROMPT_INJECTION_SYSTEM_GUARD,
    "",
    `Task: Analyze this ${input.type} item report (and attached photo if present) and extract structured metadata.`,
    `Reported category hint: ${input.reportedCategory}`,
    wrapUntrustedText("title", input.title),
    wrapUntrustedText("description", input.description),
    wrapUntrustedText("location_label", input.locationLabel),
    "",
    "Rules:",
    "- Separate non-sensitive public attributes (brand, colour, publicSummary) from sensitiveDetails.",
    "- Put serial numbers, engravings, cardholder names, inner pocket contents, stickers on hidden sides, or specific lockscreen details into sensitiveDetails so they can be used for ownership verification.",
    "- publicSummary and imageAltText MUST NOT expose serial numbers, private marks, or personal names.",
  ].join("\n");

  const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [textPrompt];

  if (input.imageBytes && input.imageMimeType) {
    contents.push({
      inlineData: {
        data: input.imageBytes.toString("base64"),
        mimeType: input.imageMimeType,
      },
    });
  }

  const response = await runWithTimeoutAndRetry("extractItem", () =>
    ai.models.generateContent({
      model: env.GEMINI_FLASH_MODEL,
      contents,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(geminiExtractionSchema),
      },
    })
  );

  if (!response.text) {
    throw new ExternalServiceError("Gemini", "Empty extraction response.");
  }

  const parsedJson = JSON.parse(response.text) as unknown;
  return geminiExtractionSchema.parse(parsedJson);
}
