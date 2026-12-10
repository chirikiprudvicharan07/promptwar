import { NextResponse } from "next/server";

export async function POST(_request: Request): Promise<NextResponse> {
  return NextResponse.json(
    {
      error: {
        message:
          "FCM push delivery is no longer configured. Use the authenticated Supabase Realtime inbox.",
      },
    },
    { status: 410 }
  );
}
