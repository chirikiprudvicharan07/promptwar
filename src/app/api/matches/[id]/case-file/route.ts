import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { getCaseFileForUser } from "@/services/caseFileService";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const caseFile = await getCaseFileForUser(id, user.uid);
    return NextResponse.json({ caseFile });
  } catch (err) {
    return toErrorResponse(err);
  }
}
