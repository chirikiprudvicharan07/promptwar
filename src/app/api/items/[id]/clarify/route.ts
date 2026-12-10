import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import {
  getClarifyingQuestionForItem,
  submitClarifyingAnswerForItem,
} from "@/services/clarifyService";

const clarifyAnswerSchema = z.object({
  attributeKey: z.enum(["colour", "brand", "location", "timeframe"]),
  answer: z.string().trim().min(1).max(160),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const question = await getClarifyingQuestionForItem(id, user.uid);
    return NextResponse.json({ question });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const input = await parseJsonBody(request, clarifyAnswerSchema);
    const result = await submitClarifyingAnswerForItem({
      itemId: id,
      requesterUid: user.uid,
      attributeKey: input.attributeKey,
      answer: input.answer,
    });
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
