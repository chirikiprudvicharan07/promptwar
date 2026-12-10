import { NextResponse } from "next/server";
import { requireAuth } from "@/services/authService";
import { getItemEmbedding } from "@/repositories/itemRepo";
import { NotFoundError } from "@/domain/errors";
import { getMatchesForUserItem, rerunMatchingForUser } from "@/services/matchingService";
import { toErrorResponse } from "@/lib/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const matches = await getMatchesForUserItem(id, user.uid);
    return NextResponse.json({ matches });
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
    const embedding = await getItemEmbedding(id);
    if (!embedding) {
      throw new NotFoundError("Item embedding");
    }
    const matches = await rerunMatchingForUser(id, user.uid, embedding);
    return NextResponse.json({ matches });
  } catch (err) {
    return toErrorResponse(err);
  }
}
