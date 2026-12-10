import { z } from "zod";
import { getServerEnv } from "@/config/env";
import { geminiComparisonSchema, type GeminiComparison } from "@/domain/schemas";
import { ExternalServiceError } from "@/domain/errors";
import { getGeminiClient, runWithTimeoutAndRetry } from "./client";
import { PROMPT_INJECTION_SYSTEM_GUARD, wrapUntrustedText } from "./promptSafety";

export interface CompareItemsInput {
  lostTitle: string;
  lostSummary: string;
  lostBrand: string | null;
  lostColour: string | null;
  lostImage?: { bytes: Buffer; mimeType: string };
  foundTitle: string;
  foundSummary: string;
  foundBrand: string | null;
  foundColour: string | null;
  foundImage?: { bytes: Buffer; mimeType: string };
}

export async function compareItemsWithGemini(input: CompareItemsInput): Promise<GeminiComparison> {
  const env = getServerEnv();
  const ai = getGeminiClient();

  const prompt = [
    PROMPT_INJECTION_SYSTEM_GUARD,
    "",
    "Task: Compare a LOST item report and a candidate FOUND item report.",
    "Evaluate visual appearance (from images if attached) and non-sensitive attributes (brand, colour, item type, shape).",
    "",
    "LOST ITEM:",
    wrapUntrustedText("lost_title", input.lostTitle),
    wrapUntrustedText("lost_summary", input.lostSummary),
    `Brand: ${input.lostBrand ?? "unknown"}, Colour: ${input.lostColour ?? "unknown"}`,
    "",
    "FOUND ITEM:",
    wrapUntrustedText("found_title", input.foundTitle),
    wrapUntrustedText("found_summary", input.foundSummary),
    `Brand: ${input.foundBrand ?? "unknown"}, Colour: ${input.foundColour ?? "unknown"}`,
    "",
    "Rules:",
    "- Score visualScore in [0.0, 1.0]. If neither or only one image is present, base visualScore conservatively on described physical appearance.",
    "- Write a clear, plain-language explanation of why they match or differ.",
    "- NEVER mention serial numbers, hidden inner contents, or personal names.",
  ].join("\n");

  const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [prompt];

  if (input.lostImage) {
    contents.push({
      inlineData: {
        data: input.lostImage.bytes.toString("base64"),
        mimeType: input.lostImage.mimeType,
      },
    });
  }
  if (input.foundImage) {
    contents.push({
      inlineData: {
        data: input.foundImage.bytes.toString("base64"),
        mimeType: input.foundImage.mimeType,
      },
    });
  }

  const response = await runWithTimeoutAndRetry("compareItems", () =>
    ai.models.generateContent({
      model: env.GEMINI_FLASH_MODEL,
      contents,
      config: {
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(geminiComparisonSchema),
      },
    })
  );

  if (!response.text) {
    throw new ExternalServiceError("Gemini", "Empty comparison response.");
  }

  return geminiComparisonSchema.parse(JSON.parse(response.text) as unknown);
}
