import { getSupabaseAdminClient } from "@/repositories/supabaseClients";
import { ForbiddenError, UnauthorizedError } from "@/domain/errors";

export interface AuthenticatedUser {
  uid: string;
  displayName: string;
}

/**
 * Verifies the Supabase access token from the Authorization: Bearer <token> header.
 * Never exposes email or phone numbers in the returned user context across users.
 */
export async function requireAuth(request: Request): Promise<AuthenticatedUser> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing or malformed Authorization header.");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new UnauthorizedError("Empty bearer token.");
  }

  try {
    const { data, error } = await getSupabaseAdminClient().auth.getUser(token);
    if (error || !data.user) {
      throw new UnauthorizedError("Invalid or expired Supabase access token.");
    }
    const displayName =
      typeof data.user.user_metadata.full_name === "string" &&
      data.user.user_metadata.full_name.trim().length > 0
        ? data.user.user_metadata.full_name.trim()
        : `Detective ${data.user.id.slice(0, 6)}`;
    return {
      uid: data.user.id,
      displayName,
    };
  } catch {
    throw new UnauthorizedError("Invalid or expired Supabase access token.");
  }
}

export function assertOwnership(
  actualOwnerId: string,
  requesterUid: string,
  resourceName = "record"
): void {
  if (actualOwnerId !== requesterUid) {
    throw new ForbiddenError(`You do not own this ${resourceName}.`);
  }
}

export function assertParticipant(
  allowedUids: readonly string[],
  requesterUid: string,
  resourceName = "record"
): void {
  if (!allowedUids.includes(requesterUid)) {
    throw new ForbiddenError(`You are not authorized to access this ${resourceName}.`);
  }
}
