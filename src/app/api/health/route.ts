import { NextResponse } from "next/server";
import { getServerEnv } from "@/config/env";

export async function GET(): Promise<NextResponse> {
  const env = getServerEnv();
  return NextResponse.json({
    status: "ok",
    service: "lost-and-found-detective",
    models: {
      flash: env.GEMINI_FLASH_MODEL,
      embedding: env.GEMINI_EMBEDDING_MODEL,
      embeddingDimensions: env.GEMINI_EMBEDDING_DIMENSIONS,
    },
    timestamp: new Date().toISOString(),
  });
}
