import { NextResponse } from "next/server";
import { requireAuth } from "@/services/authService";
import { getPublicItemForUser } from "@/services/itemService";
import { listClaimsForParticipant } from "@/repositories/claimRepo";
import { toErrorResponse } from "@/lib/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;

    const claims = await listClaimsForParticipant(user.uid);
    const hasVerifiedClaim = claims.some(
      (c) =>
        c.foundItemId === id &&
        c.claimantId === user.uid &&
        (c.status === "VERIFIED" || c.status === "HANDOVER_SCHEDULED" || c.status === "RECOVERED")
    );

    const item = await getPublicItemForUser(id, user.uid, hasVerifiedClaim);
    return NextResponse.json({ item });
  } catch (err) {
    return toErrorResponse(err);
  }
}
