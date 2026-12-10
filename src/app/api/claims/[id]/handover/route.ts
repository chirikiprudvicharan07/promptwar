import { NextResponse } from "next/server";
import { handoverConfirmInputSchema, handoverProposalInputSchema } from "@/domain/schemas";
import { parseJsonBody, toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import {
  confirmClaimHandover,
  getSuggestedVenueForClaim,
  proposeClaimHandover,
} from "@/services/handoverService";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const suggestion = await getSuggestedVenueForClaim(id, user.uid);
    return NextResponse.json({ suggestion });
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
    const input = await parseJsonBody(request, handoverProposalInputSchema);
    const bundle = await proposeClaimHandover({
      user,
      claimId: id,
      ...input,
    });
    return NextResponse.json(bundle);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const input = await parseJsonBody(request, handoverConfirmInputSchema);
    const bundle = await confirmClaimHandover({
      user,
      claimId: id,
      otpCode: input.otpCode,
    });
    return NextResponse.json(bundle);
  } catch (err) {
    return toErrorResponse(err);
  }
}
