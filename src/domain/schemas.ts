import { z } from "zod";

export const ITEM_CATEGORIES = [
  "ELECTRONICS",
  "WALLET_ID",
  "KEYS",
  "BAG",
  "JEWELRY",
  "DOCUMENTS",
  "CLOTHING",
  "OTHER",
] as const;

export const itemCategorySchema = z.enum(ITEM_CATEGORIES);
export type ItemCategory = z.infer<typeof itemCategorySchema>;

export const itemTypeSchema = z.enum(["LOST", "FOUND"]);
export type ItemType = z.infer<typeof itemTypeSchema>;

export const RECOVERY_STATES = [
  "REPORTED",
  "MATCHING",
  "MATCH_FOUND",
  "CLAIMED",
  "VERIFYING",
  "VERIFIED",
  "HANDOVER_SCHEDULED",
  "RECOVERED",
  "REJECTED",
  "NEEDS_REVIEW",
  "EXPIRED",
] as const;

export const recoveryStateSchema = z.enum(RECOVERY_STATES);
export type RecoveryState = z.infer<typeof recoveryStateSchema>;

export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: z.string().trim().min(2).max(200),
});
export type GeoLocation = z.infer<typeof locationSchema>;

export const routeStopSchema = z.object({
  order: z.number().int().min(1).max(20),
  label: z.string().trim().min(2).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  visitedAt: z.string().datetime({ offset: true }),
});
export type RouteStop = z.infer<typeof routeStopSchema>;

export const createItemInputSchema = z
  .object({
    type: itemTypeSchema,
    category: itemCategorySchema,
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(10).max(2000),
    occurredAt: z.string().datetime({ offset: true }),
    location: locationSchema,
    routeStops: z.array(routeStopSchema).max(10).optional(),
    photoStoragePath: z.string().trim().min(1).max(400).nullable().optional(),
    photoMimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === "FOUND" && !data.photoStoragePath) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["photoStoragePath"],
        message: "A photo is required when reporting a found item.",
      });
    }
  });

export type CreateItemInput = z.infer<typeof createItemInputSchema>;

/**
 * Schema enforced on Gemini extraction output via responseJsonSchema.
 */
export const geminiExtractionSchema = z.object({
  category: itemCategorySchema.describe("Best-matching standardized item category."),
  brand: z.string().nullable().describe("Visible or stated brand/manufacturer, or null."),
  colour: z.string().nullable().describe("Primary and secondary colours, or null."),
  distinguishingMarks: z
    .array(z.string())
    .describe("Scratches, stickers, dents, keychains, wear patterns."),
  visibleText: z
    .array(z.string())
    .describe("Serial numbers, engravings, monograms, card names, or printed text."),
  sensitiveDetails: z
    .array(z.string())
    .describe(
      "Private details (serials, inner contents, hidden marks, lockscreen details) reserved strictly for ownership verification."
    ),
  publicSummary: z
    .string()
    .describe(
      "Safe non-sensitive 1-2 sentence summary suitable for public match previews without revealing private marks."
    ),
  imageAltText: z
    .string()
    .describe(
      "Accessible descriptive alt text for screen readers without exposing private serials."
    ),
});

export type GeminiExtraction = z.infer<typeof geminiExtractionSchema>;

export const geminiComparisonSchema = z.object({
  visualScore: z
    .number()
    .min(0)
    .max(1)
    .describe("Visual and physical attribute similarity between 0.0 and 1.0."),
  attributeOverlap: z.array(z.string()).describe("Matching non-sensitive attributes."),
  attributeConflicts: z.array(z.string()).describe("Conflicting or mismatched attributes."),
  explanation: z
    .string()
    .describe("Plain-language 1-3 sentence explanation of why these items match or differ."),
});

export type GeminiComparison = z.infer<typeof geminiComparisonSchema>;

export const publicItemViewSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  type: itemTypeSchema,
  status: recoveryStateSchema,
  category: itemCategorySchema,
  title: z.string(),
  description: z.string(),
  occurredAt: z.string(),
  location: locationSchema,
  routeStops: z.array(routeStopSchema).optional(),
  photo: z
    .object({
      hasPhoto: z.boolean(),
      altText: z.string(),
      signedUrl: z.string().nullable(),
    })
    .nullable(),
  publicAttributes: z.object({
    category: itemCategorySchema,
    brand: z.string().nullable(),
    colour: z.string().nullable(),
    publicSummary: z.string(),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type PublicItemView = z.infer<typeof publicItemViewSchema>;

export const createClaimInputSchema = z.object({
  matchId: z.string().trim().min(1).max(200),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const verifyAnswersInputSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1),
        answer: z.string().trim().min(1).max(500),
      })
    )
    .min(1)
    .max(5),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const reviewDecisionInputSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z.string().trim().min(3).max(500),
});

export const handoverProposalInputSchema = z.object({
  venueName: z.string().trim().min(3).max(120),
  venueAddress: z.string().trim().min(5).max(240),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  scheduledWindow: z.string().trim().min(5).max(120),
});

export const handoverConfirmInputSchema = z.object({
  otpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "One-time code must be 6 digits."),
});

export const fcmTokenInputSchema = z.object({
  token: z.string().trim().min(20).max(500),
});
