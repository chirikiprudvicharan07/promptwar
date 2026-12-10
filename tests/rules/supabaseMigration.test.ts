import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261210000000_initial_schema.sql"),
  "utf8"
);

describe("Supabase migration access controls", () => {
  it("enables row-level security on every application table", () => {
    for (const table of [
      "items",
      "private_item_details",
      "matches",
      "claims",
      "private_claim_secrets",
      "agent_events",
      "notifications",
    ]) {
      expect(migration).toMatch(
        new RegExp(`alter table public\\.${table} enable row level security;`)
      );
    }
  });

  it("keeps app records and private details unavailable to direct client table queries", () => {
    expect(migration).toContain(
      "revoke all on public.items, public.matches, public.claims, public.agent_events, public.notifications from anon, authenticated;"
    );
    expect(migration).toContain(
      "revoke all on public.private_item_details, public.private_claim_secrets from anon, authenticated;"
    );
    expect(migration).toContain("grant select on public.notifications to authenticated;");
    expect(migration).not.toContain("grant select on public.items");
    expect(migration).not.toContain("grant select on public.matches");
    expect(migration).not.toContain("grant select on public.claims");
  });

  it("limits privileged data functions to the service role", () => {
    expect(migration).toContain(
      "revoke all on function public.create_item_with_private_details(text, jsonb, jsonb, text) from public, anon, authenticated;"
    );
    expect(migration).toContain(
      "grant execute on function public.create_item_with_private_details(text, jsonb, jsonb, text) to service_role;"
    );
    expect(migration).toContain(
      "revoke all on function public.find_nearest_vector_candidates(text, text, text, integer) from public, anon, authenticated;"
    );
    expect(migration).toContain(
      "grant execute on function public.find_nearest_vector_candidates(text, text, text, integer) to service_role;"
    );
  });
});
