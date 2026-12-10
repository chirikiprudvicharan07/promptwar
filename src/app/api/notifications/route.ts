import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/http";
import { requireAuth } from "@/services/authService";
import { listUserNotifications } from "@/repositories/notificationRepo";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    const notifications = await listUserNotifications(user.uid);
    return NextResponse.json({ notifications });
  } catch (err) {
    return toErrorResponse(err);
  }
}
