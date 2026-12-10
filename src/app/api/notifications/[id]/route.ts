import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { markNotificationRead } from "@/repositories/notificationRepo";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const { id } = await context.params;
    await markNotificationRead(user.uid, id);
    return NextResponse.json({ updated: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
