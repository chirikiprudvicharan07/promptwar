import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { getClaimBundleForUser } from "@/services/verificationService";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const bundle = await getClaimBundleForUser(id, user.uid);
    return NextResponse.json(bundle);
  } catch (err) {
    return toErrorResponse(err);
  }
}
