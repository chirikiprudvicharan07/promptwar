import { NotFoundError } from "@/domain/errors";
import { buildDetectiveCaseFile, type DetectiveCaseFile } from "@/domain/caseFile";
import { getClaimByMatchId, listAgentEvents } from "@/repositories/claimRepo";
import { getMatchById } from "@/repositories/matchRepo";
import { assertParticipant } from "./authService";
import { getPublicItemForUser } from "./itemService";

export async function getCaseFileForUser(
  matchId: string,
  requesterUid: string
): Promise<DetectiveCaseFile> {
  const match = await getMatchById(matchId);
  if (!match) {
    throw new NotFoundError("Match");
  }
  assertParticipant([match.lostOwnerId, match.foundOwnerId], requesterUid, "match");

  const [lostItem, foundItem, claim] = await Promise.all([
    getPublicItemForUser(match.lostItemId, requesterUid),
    getPublicItemForUser(match.foundItemId, requesterUid),
    getClaimByMatchId(match.id),
  ]);

  const agentEvents = claim ? await listAgentEvents(claim.id) : [];

  return buildDetectiveCaseFile({
    match,
    lostItem,
    foundItem,
    claim,
    agentEvents,
  });
}
