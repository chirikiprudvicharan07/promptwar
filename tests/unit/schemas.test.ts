import { describe, expect, it } from "vitest";
import {
  createItemInputSchema,
  geminiExtractionSchema,
  handoverConfirmInputSchema,
} from "@/domain/schemas";

describe("domain schemas", () => {
  it("requires a photo when reporting a FOUND item", () => {
    const result = createItemInputSchema.safeParse({
      type: "FOUND",
      category: "ELECTRONICS",
      title: "Silver earbuds case",
      description: "Found near the library entrance with minor scratch.",
      occurredAt: "2026-12-09T10:00:00Z",
      location: { lat: 37.7749, lng: -122.4194, label: "Main Library" },
      photoStoragePath: null,
    });
    expect(result.success).toBe(false);
  });

  it("allows LOST item without a photo", () => {
    const result = createItemInputSchema.safeParse({
      type: "LOST",
      category: "KEYS",
      title: "Blue lanyard with 3 keys",
      description: "Lost somewhere between the cafe and subway station.",
      occurredAt: "2026-12-09T09:30:00Z",
      location: { lat: 37.7749, lng: -122.4194, label: "Central Cafe" },
      photoStoragePath: null,
    });
    expect(result.success).toBe(true);
  });

  it("validates Gemini structured extraction payload", () => {
    const parsed = geminiExtractionSchema.parse({
      category: "WALLET_ID",
      brand: "Bellroy",
      colour: "Navy Blue",
      distinguishingMarks: ["Scuff on bottom right corner"],
      visibleText: ["A. PATEL"],
      sensitiveDetails: ["Contains green metro card and gym tag #4412"],
      publicSummary: "Navy blue leather bifold wallet with light corner wear.",
      imageAltText: "Navy blue leather wallet resting on a wooden table",
    });
    expect(parsed.category).toBe("WALLET_ID");
    expect(parsed.sensitiveDetails).toHaveLength(1);
  });

  it("validates 6-digit handover OTP code", () => {
    expect(handoverConfirmInputSchema.safeParse({ otpCode: "482910" }).success).toBe(true);
    expect(handoverConfirmInputSchema.safeParse({ otpCode: "abc123" }).success).toBe(false);
    expect(handoverConfirmInputSchema.safeParse({ otpCode: "12345" }).success).toBe(false);
  });
});
