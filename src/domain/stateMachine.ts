import { InvalidStateTransitionError, ForbiddenError } from "./errors";
import type { RecoveryState } from "./schemas";

export type ActorRole = "LOSER" | "FINDER" | "SYSTEM" | "REVIEWER";

interface TransitionRule {
  readonly next: readonly RecoveryState[];
  readonly allowedActors: readonly ActorRole[];
}

/**
 * Explicit persisted recovery state machine.
 * Code—not the LLM—enforces every state transition and actor permission.
 */
const TRANSITION_TABLE: Record<RecoveryState, TransitionRule> = {
  REPORTED: {
    next: ["MATCHING", "EXPIRED"],
    allowedActors: ["SYSTEM"],
  },
  MATCHING: {
    next: ["MATCH_FOUND", "REPORTED", "EXPIRED"],
    allowedActors: ["SYSTEM"],
  },
  MATCH_FOUND: {
    next: ["CLAIMED", "MATCHING", "EXPIRED"],
    allowedActors: ["LOSER", "SYSTEM"],
  },
  CLAIMED: {
    next: ["VERIFYING", "REJECTED", "EXPIRED"],
    allowedActors: ["SYSTEM", "LOSER"],
  },
  VERIFYING: {
    next: ["VERIFIED", "NEEDS_REVIEW", "REJECTED", "EXPIRED"],
    allowedActors: ["SYSTEM"],
  },
  NEEDS_REVIEW: {
    next: ["VERIFIED", "REJECTED", "EXPIRED"],
    allowedActors: ["FINDER", "REVIEWER", "SYSTEM"],
  },
  VERIFIED: {
    next: ["HANDOVER_SCHEDULED", "EXPIRED"],
    allowedActors: ["FINDER", "LOSER", "SYSTEM"],
  },
  HANDOVER_SCHEDULED: {
    next: ["RECOVERED", "EXPIRED", "NEEDS_REVIEW"],
    allowedActors: ["FINDER", "LOSER", "SYSTEM", "REVIEWER"],
  },
  RECOVERED: {
    next: [],
    allowedActors: [],
  },
  REJECTED: {
    next: [],
    allowedActors: [],
  },
  EXPIRED: {
    next: [],
    allowedActors: [],
  },
};

export function canTransition(from: RecoveryState, to: RecoveryState): boolean {
  return TRANSITION_TABLE[from].next.includes(to);
}

export function isActorAllowedForTransition(from: RecoveryState, actor: ActorRole): boolean {
  return TRANSITION_TABLE[from].allowedActors.includes(actor);
}

export function assertTransition(
  from: RecoveryState,
  to: RecoveryState,
  actor: ActorRole
): RecoveryState {
  if (!canTransition(from, to)) {
    throw new InvalidStateTransitionError(from, to);
  }
  if (!isActorAllowedForTransition(from, actor)) {
    throw new ForbiddenError(
      `Actor role ${actor} is not permitted to transition from ${from} to ${to}.`
    );
  }
  return to;
}

export function isTerminalState(state: RecoveryState): boolean {
  return TRANSITION_TABLE[state].next.length === 0;
}

export function getAllowedNextStates(state: RecoveryState): readonly RecoveryState[] {
  return TRANSITION_TABLE[state].next;
}
