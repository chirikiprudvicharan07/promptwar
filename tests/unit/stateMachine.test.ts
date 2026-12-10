import { describe, expect, it } from "vitest";
import {
  assertTransition,
  canTransition,
  getAllowedNextStates,
  isTerminalState,
} from "@/domain/stateMachine";
import { ForbiddenError, InvalidStateTransitionError } from "@/domain/errors";

describe("recovery state machine", () => {
  it("allows valid forward lifecycle transitions", () => {
    expect(assertTransition("REPORTED", "MATCHING", "SYSTEM")).toBe("MATCHING");
    expect(assertTransition("MATCHING", "MATCH_FOUND", "SYSTEM")).toBe("MATCH_FOUND");
    expect(assertTransition("MATCH_FOUND", "CLAIMED", "LOSER")).toBe("CLAIMED");
    expect(assertTransition("CLAIMED", "VERIFYING", "SYSTEM")).toBe("VERIFYING");
    expect(assertTransition("VERIFYING", "VERIFIED", "SYSTEM")).toBe("VERIFIED");
    expect(assertTransition("VERIFIED", "HANDOVER_SCHEDULED", "FINDER")).toBe("HANDOVER_SCHEDULED");
    expect(assertTransition("HANDOVER_SCHEDULED", "RECOVERED", "FINDER")).toBe("RECOVERED");
  });

  it("supports NEEDS_REVIEW, REJECTED, and EXPIRED paths", () => {
    expect(assertTransition("VERIFYING", "NEEDS_REVIEW", "SYSTEM")).toBe("NEEDS_REVIEW");
    expect(assertTransition("NEEDS_REVIEW", "VERIFIED", "REVIEWER")).toBe("VERIFIED");
    expect(assertTransition("NEEDS_REVIEW", "REJECTED", "FINDER")).toBe("REJECTED");
    expect(assertTransition("REPORTED", "EXPIRED", "SYSTEM")).toBe("EXPIRED");
  });

  it("rejects skipped or backward invalid transitions", () => {
    expect(canTransition("REPORTED", "VERIFIED")).toBe(false);
    expect(() => assertTransition("REPORTED", "VERIFIED", "SYSTEM")).toThrow(
      InvalidStateTransitionError
    );
    expect(() => assertTransition("CLAIMED", "RECOVERED", "LOSER")).toThrow(
      InvalidStateTransitionError
    );
  });

  it("enforces actor role permissions on transitions", () => {
    expect(() => assertTransition("VERIFYING", "VERIFIED", "LOSER")).toThrow(ForbiddenError);
    expect(() => assertTransition("NEEDS_REVIEW", "VERIFIED", "LOSER")).toThrow(ForbiddenError);
    expect(() => assertTransition("REPORTED", "MATCHING", "FINDER")).toThrow(ForbiddenError);
  });

  it("identifies terminal states accurately", () => {
    expect(isTerminalState("RECOVERED")).toBe(true);
    expect(isTerminalState("REJECTED")).toBe(true);
    expect(isTerminalState("EXPIRED")).toBe(true);
    expect(isTerminalState("VERIFYING")).toBe(false);
    expect(getAllowedNextStates("RECOVERED")).toEqual([]);
  });
});
