import { NextResponse } from "next/server";
import { requireAuth } from "@/services/authService";
import { getPublicItemForUser } from "@/services/itemService";
import { toErrorResponse } from "@/lib/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    const item = await getPublicItemForUser(id, user.uid);
    return NextResponse.json({ item });
  } catch (err) {
    return toErrorResponse(err);
  }
}
