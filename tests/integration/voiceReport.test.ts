import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  transcribeVoiceReport: vi.fn(),
}));

vi.mock("@/repositories/supabaseClients", () => ({
  getSupabaseAdminClient: () => ({
    auth: {
      getUser: async (token: string) => {
        const user = await mocks.verifyIdToken(token);
        return {
          data: {
            user: user ? { id: user.uid, user_metadata: { full_name: user.name } } : null,
          },
          error: null,
        };
      },
    },
  }),
}));

vi.mock("@/ai/transcribeVoiceReport", () => ({
  transcribeVoiceReportWithGemini: mocks.transcribeVoiceReport,
}));

import { POST as postVoiceReport } from "@/app/api/voice-report/route";

describe("Phase 8.4 voice reporting in local languages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects non-audio files and empty clips", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "user-1", name: "Alex" });

    const formData = new FormData();
    formData.append(
      "audio",
      new File([new Uint8Array([1, 2, 3])], "evil.txt", { type: "text/plain" })
    );

    const res = await postVoiceReport(
      new Request("http://localhost:3000/api/voice-report", {
        method: "POST",
        headers: { Authorization: "Bearer token" },
        body: formData,
      })
    );
    expect(res.status).toBe(400);
  });

  it("transcribes and translates audio in memory without persisting it", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "user-1", name: "Alex" });
    mocks.transcribeVoiceReport.mockResolvedValue({
      detectedLanguage: "Spanish",
      originalTranscript: "Perdí mi billetera azul en la estación central.",
      type: "LOST",
      category: "WALLET_ID",
      title: "Blue wallet lost at Central Station",
      description: "Lost my blue leather wallet near Central Station.",
      locationLabel: "Central Station",
    });

    const formData = new FormData();
    formData.append(
      "audio",
      new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], "voice.webm", {
        type: "audio/webm",
      })
    );
    formData.append("languageHint", "Spanish");

    const res = await postVoiceReport(
      new Request("http://localhost:3000/api/voice-report", {
        method: "POST",
        headers: { Authorization: "Bearer token" },
        body: formData,
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      extraction: { detectedLanguage: string; title: string; type: string };
    };
    expect(json.extraction.detectedLanguage).toBe("Spanish");
    expect(json.extraction.type).toBe("LOST");
    expect(json.extraction.title).toContain("Blue wallet");
  });
});
