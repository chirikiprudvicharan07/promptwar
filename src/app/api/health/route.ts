import { NextResponse } from "next/server";
import { getServerEnv } from "@/config/env";
import { getSupabaseAdminClient } from "@/repositories/supabaseClients";

export async function GET(): Promise<NextResponse> {
  const env = getServerEnv();
  const supabaseServerConfigured = Boolean(
    (env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL) && env.SUPABASE_SERVICE_ROLE_KEY
  );
  const geminiConfigured = Boolean(env.GEMINI_API_KEY);
  const appSecretPepperConfigured =
    env.APP_SECRET_PEPPER.length >= 32 &&
    env.APP_SECRET_PEPPER !== "dev-only-secret-pepper-replace-in-prod";
  let itemSchemaReady = false;

  if (supabaseServerConfigured) {
    try {
      const { error } = await getSupabaseAdminClient().from("items").select("id").limit(0);
      if (error) {
        console.error("Supabase item schema readiness check failed:", error.message);
      } else {
        itemSchemaReady = true;
      }
    } catch (error) {
      console.error("Supabase item schema readiness check failed:", error);
    }
  }

  return NextResponse.json({
    status: "ok",
    service: "lost-and-found-detective",
    capabilities: {
      authenticationConfigured: Boolean(
        env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ),
      supabaseServerConfigured,
      itemSchemaReady,
      geminiConfigured,
      appSecretPepperConfigured,
      reportSubmissionReady:
        supabaseServerConfigured &&
        itemSchemaReady &&
        geminiConfigured &&
        appSecretPepperConfigured,
    },
    models: {
      flash: env.GEMINI_FLASH_MODEL,
      embedding: env.GEMINI_EMBEDDING_MODEL,
      embeddingDimensions: env.GEMINI_EMBEDDING_DIMENSIONS,
    },
    timestamp: new Date().toISOString(),
  });
}
