import { NextResponse } from "next/server";
import { getServerEnv } from "@/config/env";
import { ForbiddenError } from "@/domain/errors";
import { toErrorResponse } from "@/lib/http";
import { seedDetectiveScenarios } from "@/lib/seedData";
import { requireAuth } from "@/services/authService";

/**
 * Allows a single authenticated judge to populate realistic Lost + Found + Fraud scenarios
 * under their own UID so they can test both Loser and Finder workflows end-to-end.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    if (process.env.NODE_ENV === "production") {
      throw new ForbiddenError("Demo scenario adoption is disabled in production.");
    }

    const env = getServerEnv();
    if (!env.ENABLE_DEMO_ROLE_SWITCH) {
      throw new ForbiddenError("Demo scenario adoption is disabled in this environment.");
    }
    const user = await requireAuth(request);
    const shortPrefix = `j-${user.uid.slice(0, 6)}-`;
    const seeded = await seedDetectiveScenarios({
      loserUid: user.uid,
      finderUid: user.uid,
      prefix: shortPrefix,
    });
    return NextResponse.json({ seeded }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
