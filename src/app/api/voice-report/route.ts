import { NextResponse } from "next/server";
import { MATCHING_CONFIG } from "@/config/matching";
import { ValidationError } from "@/domain/errors";
import { toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { enforceRateLimit } from "@/services/rateLimitService";
import { transcribeVoiceReportWithGemini } from "@/ai/transcribeVoiceReport";

const ALLOWED_AUDIO_MIME_PREFIXES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
] as const;

function normalizeAudioMime(rawType: string): string | null {
  const base = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (ALLOWED_AUDIO_MIME_PREFIXES.includes(base as (typeof ALLOWED_AUDIO_MIME_PREFIXES)[number])) {
    return base === "audio/x-wav" ? "audio/wav" : base;
  }
  return null;
}

/**
 * Processes voice audio strictly in memory and discards it immediately after Gemini
 * transcribes and translates it into editable report fields. Audio is never persisted.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    enforceRateLimit("voiceReport", user.uid);

    const formData = await request.formData();
    const audioFile = formData.get("audio");
    const languageHintRaw = formData.get("languageHint");
    const languageHint =
      typeof languageHintRaw === "string" && languageHintRaw.trim().length > 0
        ? languageHintRaw.trim().slice(0, 60)
        : undefined;

    if (!(audioFile instanceof File)) {
      throw new ValidationError("Missing 'audio' file in multipart upload.");
    }

    const mimeType = normalizeAudioMime(audioFile.type);
    if (!mimeType) {
      throw new ValidationError("Unsupported audio format. Use WebM, OGG, MP4, MP3, or WAV audio.");
    }

    const arrayBuffer = await audioFile.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new ValidationError("Recorded audio clip is empty.");
    }
    if (arrayBuffer.byteLength > MATCHING_CONFIG.uploads.maxBytes) {
      throw new ValidationError("Audio clip exceeds 5 MB limit.");
    }

    const audioBytes = Buffer.from(arrayBuffer);
    const extraction = await transcribeVoiceReportWithGemini({
      audioBytes,
      mimeType,
      languageHint,
    });
    // Explicitly zero out audio buffer in memory after processing
    audioBytes.fill(0);

    return NextResponse.json({ extraction });
  } catch (err) {
    return toErrorResponse(err);
  }
}
