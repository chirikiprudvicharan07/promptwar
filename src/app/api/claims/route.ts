import { NextResponse } from "next/server";
import { createClaimInputSchema } from "@/domain/schemas";
import { parseJsonBody, toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { listClaimsForUser, startClaimForMatch } from "@/services/verificationService";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const status = url.searchParams.get("status") ?? undefined;
    const claims = await listClaimsForUser(user.uid, status);
    return NextResponse.json({ claims });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const input = await parseJsonBody(request, createClaimInputSchema);
    const bundle = await startClaimForMatch(user, input.matchId, input.idempotencyKey);
    return NextResponse.json(bundle, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
