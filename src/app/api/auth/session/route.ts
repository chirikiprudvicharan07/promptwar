import { NextResponse } from "next/server";
import { requireAuth } from "@/services/authService";
import { toErrorResponse } from "@/lib/http";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireAuth(request);
    return NextResponse.json({
      authenticated: true,
      user: {
        uid: user.uid,
        displayName: user.displayName,
      },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
