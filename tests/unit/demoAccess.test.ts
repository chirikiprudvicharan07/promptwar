import { describe, expect, it } from "vitest";
import { isDemoRoleSwitchEnabled, isE2EAuthMockEnabled } from "@/lib/demoAccess";

describe("demo access controls", () => {
  it("disables the demo role switch in production even when configured on", () => {
    expect(isDemoRoleSwitchEnabled("production", true)).toBe(false);
  });

  it("allows the configured demo role switch outside production", () => {
    expect(isDemoRoleSwitchEnabled("development", true)).toBe(true);
    expect(isDemoRoleSwitchEnabled("test", false)).toBe(false);
  });

  it("disables the E2E auth mock in production even when configured on", () => {
    expect(isE2EAuthMockEnabled("production", true)).toBe(false);
  });

  it("allows the E2E auth mock only when enabled outside production", () => {
    expect(isE2EAuthMockEnabled("test", true)).toBe(true);
    expect(isE2EAuthMockEnabled("development", false)).toBe(false);
  });
});
