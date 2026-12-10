import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/services/authService";
import { createItemInputSchema, itemCategorySchema, itemTypeSchema } from "@/domain/schemas";
import { listPublicItemsForUser, reportNewItem } from "@/services/itemService";
import { parseJsonBody, toErrorResponse } from "@/lib/http";

const listQuerySchema = z.object({
  type: itemTypeSchema.optional(),
  category: itemCategorySchema.optional(),
  ownerOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const parsed = listQuerySchema.parse({
      type: url.searchParams.get("type") ?? undefined,
      category: url.searchParams.get("category") ?? undefined,
      ownerOnly: url.searchParams.get("ownerOnly") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
    });

    const result = await listPublicItemsForUser({
      requesterUid: user.uid,
      type: parsed.type,
      category: parsed.category,
      ownerOnly: parsed.ownerOnly,
      limit: parsed.limit,
      cursor: parsed.cursor,
    });

    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const input = await parseJsonBody(request, createItemInputSchema);
    const created = await reportNewItem(user, input);
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
