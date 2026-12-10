import { NotFoundError } from "@/domain/errors";
import {
  rerankMatchesByAnswer,
  selectBestSeparatingQuestion,
  type ClarifyingAttributeKey,
  type RerankDelta,
  type SelectedClarifyingQuestion,
} from "@/domain/bestQuestion";
import type { PublicItemView } from "@/domain/schemas";
import { getItemById, getPrivateItemDetails, toPublicItemView } from "@/repositories/itemRepo";
import { listMatchesForItem, upsertMatch, type StoredMatch } from "@/repositories/matchRepo";
import { assertOwnership } from "./authService";

async function loadMatchCandidateMap(
  sourceItemId: string,
  matches: readonly StoredMatch[]
): Promise<{
  candidatesById: Map<string, PublicItemView>;
  reservedSensitiveTerms: string[];
}> {
  const candidateIds = Array.from(
    new Set(matches.map((m) => (m.lostItemId === sourceItemId ? m.foundItemId : m.lostItemId)))
  );

  const candidatesById = new Map<string, PublicItemView>();
  const reservedSensitiveTerms: string[] = [];

  await Promise.all(
    candidateIds.map(async (cid) => {
      const [item, priv] = await Promise.all([getItemById(cid), getPrivateItemDetails(cid)]);
      if (item) {
        candidatesById.set(cid, toPublicItemView(item, null));
      }
      if (priv) {
        reservedSensitiveTerms.push(
          ...priv.sensitiveDetails,
          ...priv.distinguishingMarks,
          ...priv.visibleText
        );
      }
    })
  );

  return { candidatesById, reservedSensitiveTerms };
}

export async function getClarifyingQuestionForItem(
  itemId: string,
  requesterUid: string
): Promise<SelectedClarifyingQuestion> {
  const item = await getItemById(itemId);
  if (!item) throw new NotFoundError("Item");
  assertOwnership(item.ownerId, requesterUid, "item");

  const matches = await listMatchesForItem(itemId);
  const { candidatesById, reservedSensitiveTerms } = await loadMatchCandidateMap(itemId, matches);

  return selectBestSeparatingQuestion({
    matches,
    candidatesById,
    reservedSensitiveTerms,
  });
}

export async function submitClarifyingAnswerForItem(params: {
  itemId: string;
  requesterUid: string;
  attributeKey: ClarifyingAttributeKey;
  answer: string;
}): Promise<{ matches: StoredMatch[]; deltas: RerankDelta[] }> {
  const item = await getItemById(params.itemId);
  if (!item) throw new NotFoundError("Item");
  assertOwnership(item.ownerId, params.requesterUid, "item");

  const matches = await listMatchesForItem(params.itemId);
  const { candidatesById } = await loadMatchCandidateMap(params.itemId, matches);

  const { reranked, deltas } = rerankMatchesByAnswer({
    matches,
    candidatesById,
    attributeKey: params.attributeKey,
    answer: params.answer,
  });

  await Promise.all(
    reranked.map((m) =>
      upsertMatch({
        lostItemId: m.lostItemId,
        foundItemId: m.foundItemId,
        lostOwnerId: m.lostOwnerId,
        foundOwnerId: m.foundOwnerId,
        scores: m.scores,
        attributeOverlap: m.attributeOverlap,
        attributeConflicts: m.attributeConflicts,
        explanation: m.explanation,
        distanceKm: m.distanceKm,
        deltaHours: m.deltaHours,
        status: m.status,
      })
    )
  );

  return { matches: reranked, deltas };
}
