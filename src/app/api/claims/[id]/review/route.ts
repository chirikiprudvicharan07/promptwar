import { NextResponse } from "next/server";
import { reviewDecisionInputSchema } from "@/domain/schemas";
import { parseJsonBody, toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { reviewUncertainClaim } from "@/services/verificationService";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const input = await parseJsonBody(request, reviewDecisionInputSchema);
    const bundle = await reviewUncertainClaim({
      user,
      claimId: id,
      decision: input.decision,
      note: input.note,
    });
    return NextResponse.json(bundle);
  } catch (err) {
    return toErrorResponse(err);
  }
}
