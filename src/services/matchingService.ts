import { MATCHING_CONFIG } from "@/config/matching";
import { NotFoundError } from "@/domain/errors";
import { evaluateStage1Candidate } from "@/domain/filters";
import { scoreLocationAlongRoute } from "@/domain/routeScoring";
import { computeMatchScore, cosineDistanceToSimilarity } from "@/domain/scoring";
import { assertTransition } from "@/domain/stateMachine";
import { compareItemsWithGemini } from "@/ai/compareItems";
import {
  findNearestVectorCandidates,
  getItemById,
  updateItemStatus,
  type StoredItem,
} from "@/repositories/itemRepo";
import { listMatchesForItem, upsertMatch, type StoredMatch } from "@/repositories/matchRepo";
import { downloadImageBytes } from "@/repositories/storageRepo";
import { assertOwnership, assertParticipant } from "./authService";
import { sendUserNotification } from "./notificationService";
import { enforceRateLimit } from "./rateLimitService";

export interface RunMatchingParams {
  itemId: string;
  embedding: number[];
  sourceItem?: StoredItem;
}

/**
 * 3-stage cost-controlled matching pipeline:
 * 1. Deterministic pre-filter (category, opposite type, active status, time tolerance, Haversine distance)
 * 2. PostgreSQL pgvector cosine search on survivors
 * 3. Top-5 Gemini multimodal comparison + weighted score breakdown
 */
export async function runMatchingPipeline(params: RunMatchingParams): Promise<StoredMatch[]> {
  const source = params.sourceItem ?? (await getItemById(params.itemId));
  if (!source) {
    throw new NotFoundError("Item");
  }

  if (source.status === "REPORTED") {
    assertTransition(source.status, "MATCHING", "SYSTEM");
    await updateItemStatus(source.id, "MATCHING");
    source.status = "MATCHING";
  }

  const targetType = source.type === "LOST" ? "FOUND" : "LOST";

  // Stage 2: Vector search pre-filtered by opposite type + category
  const vectorCandidates = await findNearestVectorCandidates({
    targetType,
    category: source.category,
    queryVector: params.embedding,
    limit: MATCHING_CONFIG.pipeline.vectorSearchLimit,
  });

  // Stage 1: Apply deterministic geo/route + time-window + active-status filters
  const stage1Survivors = vectorCandidates
    .map((candidate) => {
      const filterResult = evaluateStage1Candidate(source, candidate.item);
      const lostItem = source.type === "LOST" ? source : candidate.item;
      const foundItem = source.type === "FOUND" ? source : candidate.item;

      let effectiveDistKm = filterResult.distanceKm;
      let effectiveDeltaHours = filterResult.deltaHours;
      let likelyDropZone: string | null = null;
      let passed = filterResult.passed;

      if (lostItem.routeStops && lostItem.routeStops.length > 0) {
        const routeMatch = scoreLocationAlongRoute(
          foundItem.location,
          foundItem.occurredAt,
          lostItem.routeStops
        );
        if (
          routeMatch &&
          routeMatch.distanceKm <= MATCHING_CONFIG.filters.maxDistanceKm &&
          source.category === candidate.item.category &&
          source.type !== candidate.item.type
        ) {
          effectiveDistKm = routeMatch.distanceKm;
          effectiveDeltaHours = routeMatch.deltaHours;
          likelyDropZone = routeMatch.bestZoneLabel;
          passed = true;
        }
      }

      const semanticScore = cosineDistanceToSimilarity(candidate.vectorDistance);
      const preliminary = computeMatchScore({
        semanticScore,
        visualScore: null,
        distanceKm: effectiveDistKm,
        deltaHours: effectiveDeltaHours,
      });
      return {
        candidate: candidate.item,
        filterResult: {
          ...filterResult,
          passed,
          distanceKm: effectiveDistKm,
          deltaHours: effectiveDeltaHours,
        },
        likelyDropZone,
        semanticScore,
        preliminaryTotal: preliminary.total,
      };
    })
    .filter((entry) => entry.filterResult.passed)
    .sort((a, b) => b.preliminaryTotal - a.preliminaryTotal)
    .slice(0, MATCHING_CONFIG.pipeline.geminiTopK);

  if (stage1Survivors.length === 0) {
    if (source.status === "MATCHING") {
      assertTransition("MATCHING", "REPORTED", "SYSTEM");
      await updateItemStatus(source.id, "REPORTED");
    }
    return [];
  }

  const sourceImage =
    source.photo?.hasPhoto && source.photo.storagePath
      ? {
          bytes: await downloadImageBytes(source.photo.storagePath),
          mimeType: source.photo.mimeType,
        }
      : undefined;

  const persistedMatches: StoredMatch[] = [];

  // Stage 3: Top-5 Gemini multimodal comparison
  for (const survivor of stage1Survivors) {
    const candidate = survivor.candidate;
    const lost = source.type === "LOST" ? source : candidate;
    const found = source.type === "FOUND" ? source : candidate;

    const candidateImage =
      candidate.photo?.hasPhoto && candidate.photo.storagePath
        ? {
            bytes: await downloadImageBytes(candidate.photo.storagePath),
            mimeType: candidate.photo.mimeType,
          }
        : undefined;

    const lostImage = source.type === "LOST" ? sourceImage : candidateImage;
    const foundImage = source.type === "FOUND" ? sourceImage : candidateImage;
    const bothHavePhotos = Boolean(lostImage && foundImage);

    const comparison = await compareItemsWithGemini({
      lostTitle: lost.title,
      lostSummary: lost.publicAttributes.publicSummary,
      lostBrand: lost.publicAttributes.brand,
      lostColour: lost.publicAttributes.colour,
      lostImage,
      foundTitle: found.title,
      foundSummary: found.publicAttributes.publicSummary,
      foundBrand: found.publicAttributes.brand,
      foundColour: found.publicAttributes.colour,
      foundImage,
    });

    const scores = computeMatchScore({
      semanticScore: survivor.semanticScore,
      visualScore: bothHavePhotos ? comparison.visualScore : null,
      distanceKm: survivor.filterResult.distanceKm,
      deltaHours: survivor.filterResult.deltaHours,
    });

    if (scores.total < MATCHING_CONFIG.pipeline.minTotalScoreToPersist) {
      continue;
    }

    const storedMatch = await upsertMatch({
      lostItemId: lost.id,
      foundItemId: found.id,
      lostOwnerId: lost.ownerId,
      foundOwnerId: found.ownerId,
      scores,
      attributeOverlap: comparison.attributeOverlap,
      attributeConflicts: comparison.attributeConflicts,
      explanation: comparison.explanation,
      distanceKm: Number(survivor.filterResult.distanceKm.toFixed(2)),
      deltaHours: Number(survivor.filterResult.deltaHours.toFixed(1)),
      likelyDropZone: survivor.likelyDropZone,
      status: "OPEN",
    });

    persistedMatches.push(storedMatch);

    await Promise.all([
      sendUserNotification({
        userId: lost.ownerId,
        type: "MATCH_FOUND",
        title: "Potential match found!",
        body: `A found item matched "${lost.title}" (${Math.round(scores.total * 100)}% confidence).`,
        itemId: lost.id,
        matchId: storedMatch.id,
      }),
      sendUserNotification({
        userId: found.ownerId,
        type: "MATCH_FOUND",
        title: "Potential owner match found!",
        body: `A lost report matched "${found.title}" (${Math.round(scores.total * 100)}% confidence).`,
        itemId: found.id,
        matchId: storedMatch.id,
      }),
    ]);

    if (candidate.status === "REPORTED" || candidate.status === "MATCHING") {
      await updateItemStatus(candidate.id, "MATCH_FOUND");
    }
  }

  if (persistedMatches.length > 0) {
    assertTransition("MATCHING", "MATCH_FOUND", "SYSTEM");
    await updateItemStatus(source.id, "MATCH_FOUND");
  } else if (source.status === "MATCHING") {
    assertTransition("MATCHING", "REPORTED", "SYSTEM");
    await updateItemStatus(source.id, "REPORTED");
  }

  return persistedMatches.sort((a, b) => b.scores.total - a.scores.total);
}

export async function getMatchesForUserItem(
  itemId: string,
  requesterUid: string
): Promise<StoredMatch[]> {
  const item = await getItemById(itemId);
  if (!item) {
    throw new NotFoundError("Item");
  }
  const allMatches = await listMatchesForItem(itemId);
  if (item.ownerId === requesterUid) {
    return allMatches;
  }
  return allMatches.filter(
    (m) => m.lostOwnerId === requesterUid || m.foundOwnerId === requesterUid
  );
}

export async function rerunMatchingForUser(
  itemId: string,
  requesterUid: string,
  storedEmbedding: number[]
): Promise<StoredMatch[]> {
  enforceRateLimit("aiMatch", requesterUid);
  const item = await getItemById(itemId);
  if (!item) {
    throw new NotFoundError("Item");
  }
  assertOwnership(item.ownerId, requesterUid, "item");
  assertParticipant([item.ownerId], requesterUid, "item");
  return runMatchingPipeline({
    itemId,
    embedding: storedEmbedding,
    sourceItem: item,
  });
}
