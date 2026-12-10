import { NextResponse } from "next/server";
import { fcmTokenInputSchema } from "@/domain/schemas";
import { parseJsonBody, toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { registerUserFcmToken } from "@/repositories/notificationRepo";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const input = await parseJsonBody(request, fcmTokenInputSchema);
    await registerUserFcmToken(user.uid, user.displayName, input.token);
    return NextResponse.json({ registered: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
