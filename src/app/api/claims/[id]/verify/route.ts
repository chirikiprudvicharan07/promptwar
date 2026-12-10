import { NextResponse } from "next/server";
import { verifyAnswersInputSchema } from "@/domain/schemas";
import { parseJsonBody, toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { submitClaimAnswers } from "@/services/verificationService";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const input = await parseJsonBody(request, verifyAnswersInputSchema);
    const bundle = await submitClaimAnswers({
      user,
      claimId: id,
      answers: input.answers,
      idempotencyKey: input.idempotencyKey,
    });
    return NextResponse.json(bundle);
  } catch (err) {
    return toErrorResponse(err);
  }
}
