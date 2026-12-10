"use client";

import React, { useRef, useState } from "react";
import { Mic, Square, Loader2, Languages } from "lucide-react";
import type { VoiceReportExtraction } from "@/ai/transcribeVoiceReport";

interface VoiceRecorderPanelProps {
  disabled?: boolean;
  getIdToken: () => Promise<string | null>;
  onTranscribed: (extraction: VoiceReportExtraction) => void;
}

const LANGUAGE_HINTS = [
  "Auto-detect",
  "Spanish (Español)",
  "Hindi (हिन्दी)",
  "Telugu (తెలుగు)",
  "French (Français)",
  "Arabic (العربية)",
  "Mandarin (中文)",
] as const;

export function VoiceRecorderPanel({
  disabled = false,
  getIdToken,
  onTranscribed,
}: VoiceRecorderPanelProps) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [languageHint, setLanguageHint] = useState<string>("Auto-detect");
  const [status, setStatus] = useState<string>("");
  const [transcriptPreview, setTranscriptPreview] = useState<{
    language: string;
    transcript: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function processAudioBlob(blob: Blob, filename: string) {
    setProcessing(true);
    setError(null);
    setStatus("Transcribing & translating with Gemini (audio discarded right after)…");
    try {
      const token = await getIdToken();
      if (!token) throw new Error("Voice reporting is unavailable in read-only demo mode.");

      const formData = new FormData();
      formData.append("audio", blob, filename);
      if (languageHint !== "Auto-detect") {
        formData.append("languageHint", languageHint);
      }

      const res = await fetch("/api/voice-report", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const json = (await res.json()) as {
        extraction?: VoiceReportExtraction;
        error?: { message: string };
      };
      if (!res.ok || !json.extraction) {
        throw new Error(json.error?.message || "Voice transcription failed.");
      }

      setTranscriptPreview({
        language: json.extraction.detectedLanguage,
        transcript: json.extraction.originalTranscript,
      });
      setStatus("Fields populated below! Review and edit before submitting.");
      onTranscribed(json.extraction);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process voice recording.");
      setStatus("");
    } finally {
      setProcessing(false);
    }
  }

  async function startRecording() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Browser microphone recording is unavailable. Type below or upload an audio clip.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        chunksRef.current = [];
        void processAudioBlob(blob, "voice-report.webm");
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setStatus("Recording in your language… click Stop when finished.");
    } catch {
      setError("Microphone permission denied. Typing remains available below.");
    }
  }

  function stopRecording() {
    if (recorderRef.current && recording) {
      recorderRef.current.stop();
      setRecording(false);
    }
  }

  return (
    <section
      aria-labelledby="voice-reporting-heading"
      className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Languages className="h-4 w-4 text-amber-700" aria-hidden="true" />
          <h2 id="voice-reporting-heading" className="text-sm font-bold text-slate-900">
            Voice Reporting in Local Languages (Optional)
          </h2>
        </div>
        <span className="text-[11px] font-medium text-slate-600">
          Audio is discarded immediately after processing
        </span>
      </div>

      <p className="text-xs text-slate-700">
        Speak in your preferred language. Gemini transcribes and translates into the editable fields
        below so you can review everything before submitting. Typing is always available.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label
            htmlFor="voice-lang-hint"
            className="block text-[11px] font-semibold text-slate-700"
          >
            Spoken Language
          </label>
          <select
            id="voice-lang-hint"
            value={languageHint}
            onChange={(e) => setLanguageHint(e.target.value)}
            disabled={recording || processing || disabled}
            className="mt-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
          >
            {LANGUAGE_HINTS.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        {!recording ? (
          <button
            type="button"
            disabled={processing || disabled}
            onClick={() => void startRecording()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400"
          >
            {processing ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{processing ? "Transcribing…" : "Record Voice Report"}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Stop Recording</span>
          </button>
        )}

        <div>
          <label
            htmlFor="voice-audio-upload"
            className="block text-[11px] font-semibold text-slate-700"
          >
            Or attach audio clip
          </label>
          <input
            id="voice-audio-upload"
            type="file"
            accept="audio/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav"
            disabled={recording || processing || disabled}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void processAudioBlob(file, file.name);
            }}
            className="mt-1 block text-xs text-slate-700"
          />
        </div>
      </div>

      {status && (
        <p aria-live="polite" className="text-xs font-medium text-slate-800">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-900">
          {error}
        </p>
      )}
      {transcriptPreview && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700">
          <p className="font-semibold text-slate-900">
            Detected Language: {transcriptPreview.language}
          </p>
          <p className="mt-1 italic">&ldquo;{transcriptPreview.transcript}&rdquo;</p>
        </div>
      )}
    </section>
  );
}
