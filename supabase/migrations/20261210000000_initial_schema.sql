create extension if not exists vector with schema extensions;

create table if not exists public.items (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('LOST', 'FOUND')),
  status text not null,
  category text not null,
  title text not null,
  description text not null,
  occurred_at timestamptz not null,
  location jsonb not null,
  route_stops jsonb,
  photo jsonb,
  public_attributes jsonb not null,
  embedding extensions.vector(768) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists items_type_category_idx on public.items(type, category);
create index if not exists items_owner_created_idx on public.items(owner_id, created_at desc);
create index if not exists items_embedding_hnsw_idx
  on public.items using hnsw (embedding vector_cosine_ops);

create table if not exists public.private_item_details (
  item_id text primary key references public.items(id) on delete cascade,
  distinguishing_marks jsonb not null default '[]'::jsonb,
  visible_text jsonb not null default '[]'::jsonb,
  sensitive_details jsonb not null default '[]'::jsonb,
  raw_image_path text,
  created_at timestamptz not null default now()
);

create table if not exists public.matches (
  id text primary key,
  lost_item_id text not null references public.items(id) on delete cascade,
  found_item_id text not null references public.items(id) on delete cascade,
  lost_owner_id uuid not null references auth.users(id) on delete cascade,
  found_owner_id uuid not null references auth.users(id) on delete cascade,
  scores jsonb not null,
  attribute_overlap jsonb not null default '[]'::jsonb,
  attribute_conflicts jsonb not null default '[]'::jsonb,
  explanation text not null,
  distance_km double precision not null,
  delta_hours double precision not null,
  likely_drop_zone text,
  status text not null default 'OPEN',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(lost_item_id, found_item_id)
);

create index if not exists matches_lost_item_idx on public.matches(lost_item_id);
create index if not exists matches_found_item_idx on public.matches(found_item_id);

create table if not exists public.claims (
  id text primary key,
  match_id text not null,
  lost_item_id text not null references public.items(id) on delete cascade,
  found_item_id text not null references public.items(id) on delete cascade,
  claimant_id uuid not null references auth.users(id) on delete cascade,
  finder_id uuid not null references auth.users(id) on delete cascade,
  status text not null,
  attempts_used integer not null default 0,
  questions jsonb not null default '[]'::jsonb,
  last_confidence_band text,
  fraud_flags jsonb,
  handover jsonb,
  idempotency_keys jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists claims_match_idx on public.claims(match_id);
create index if not exists claims_claimant_idx on public.claims(claimant_id, updated_at desc);
create index if not exists claims_finder_idx on public.claims(finder_id, updated_at desc);

create table if not exists public.private_claim_secrets (
  claim_id text primary key references public.claims(id) on delete cascade,
  expected_answers jsonb not null default '[]'::jsonb,
  handover_otp_hash text,
  encrypted_otp_for_claimant text,
  attempt_history jsonb not null default '[]'::jsonb
);

create table if not exists public.agent_events (
  id text primary key default gen_random_uuid()::text,
  claim_id text not null references public.claims(id) on delete cascade,
  step integer not null,
  tool_name text not null,
  summary text not null,
  from_state text not null,
  to_state text not null,
  created_at timestamptz not null default now()
);

create index if not exists agent_events_claim_step_idx on public.agent_events(claim_id, step);

create table if not exists public.notifications (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_id text,
  item_id text,
  match_id text,
  type text not null,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications(user_id, created_at desc);

create or replace function public.create_item_with_private_details(
  p_id text,
  p_item jsonb,
  p_private_details jsonb,
  p_embedding text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.items (
    id, owner_id, type, status, category, title, description, occurred_at,
    location, route_stops, photo, public_attributes, embedding
  ) values (
    p_id,
    (p_item->>'ownerId')::uuid,
    p_item->>'type',
    p_item->>'status',
    p_item->>'category',
    p_item->>'title',
    p_item->>'description',
    (p_item->>'occurredAt')::timestamptz,
    p_item->'location',
    p_item->'routeStops',
    p_item->'photo',
    p_item->'publicAttributes',
    p_embedding::extensions.vector(768)
  );

  insert into public.private_item_details (
    item_id, distinguishing_marks, visible_text, sensitive_details, raw_image_path
  ) values (
    p_id,
    coalesce(p_private_details->'distinguishingMarks', '[]'::jsonb),
    coalesce(p_private_details->'visibleText', '[]'::jsonb),
    coalesce(p_private_details->'sensitiveDetails', '[]'::jsonb),
    p_private_details->>'rawImagePath'
  );
end;
$$;

create or replace function public.create_claim_with_secrets(
  p_claim_id text,
  p_claim jsonb,
  p_secrets jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.claims (
    id, match_id, lost_item_id, found_item_id, claimant_id, finder_id,
    status, attempts_used, questions, last_confidence_band, fraud_flags,
    handover, idempotency_keys
  ) values (
    p_claim_id, p_claim->>'matchId', p_claim->>'lostItemId', p_claim->>'foundItemId',
    (p_claim->>'claimantId')::uuid, (p_claim->>'finderId')::uuid,
    p_claim->>'status', coalesce((p_claim->>'attemptsUsed')::integer, 0),
    coalesce(p_claim->'questions', '[]'::jsonb), p_claim->>'lastConfidenceBand',
    p_claim->'fraudFlags', p_claim->'handover',
    coalesce(p_claim->'idempotencyKeys', '[]'::jsonb)
  );

  insert into public.private_claim_secrets (
    claim_id, expected_answers, handover_otp_hash, encrypted_otp_for_claimant, attempt_history
  ) values (
    p_claim_id,
    coalesce(p_secrets->'expectedAnswers', '[]'::jsonb),
    p_secrets->>'handoverOtpHash',
    p_secrets->>'encryptedOtpForClaimant',
    coalesce(p_secrets->'attemptHistory', '[]'::jsonb)
  );
end;
$$;

create or replace function public.update_claim_verification(
  p_claim_id text,
  p_status text,
  p_attempts_used integer,
  p_confidence_band text,
  p_fraud_flags jsonb,
  p_idempotency_key text,
  p_attempt_record jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.claims
  set status = p_status,
      attempts_used = p_attempts_used,
      last_confidence_band = p_confidence_band,
      fraud_flags = case when jsonb_array_length(coalesce(p_fraud_flags, '[]'::jsonb)) > 0
        then p_fraud_flags else fraud_flags end,
      idempotency_keys = case when p_idempotency_key is null then idempotency_keys
        else idempotency_keys || jsonb_build_array(p_idempotency_key) end,
      updated_at = now()
  where id = p_claim_id;

  update public.private_claim_secrets
  set attempt_history = attempt_history || jsonb_build_array(p_attempt_record)
  where claim_id = p_claim_id;
end;
$$;

create or replace function public.update_claim_review_status(p_claim_id text, p_status text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.claims set status = p_status, updated_at = now() where id = p_claim_id;
$$;

create or replace function public.set_claim_handover(
  p_claim_id text,
  p_status text,
  p_handover jsonb,
  p_otp_hash text,
  p_encrypted_otp text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.claims
  set status = p_status, handover = p_handover, updated_at = now()
  where id = p_claim_id;

  update public.private_claim_secrets
  set handover_otp_hash = p_otp_hash, encrypted_otp_for_claimant = p_encrypted_otp
  where claim_id = p_claim_id;
end;
$$;

create or replace function public.mark_claim_recovered(p_claim_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.claims set status = 'RECOVERED', updated_at = now() where id = p_claim_id;
  update public.private_claim_secrets
  set handover_otp_hash = null, encrypted_otp_for_claimant = null
  where claim_id = p_claim_id;
end;
$$;

create or replace function public.upsert_match(p_match jsonb)
returns public.matches
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved public.matches;
begin
  insert into public.matches (
    id, lost_item_id, found_item_id, lost_owner_id, found_owner_id, scores,
    attribute_overlap, attribute_conflicts, explanation, distance_km, delta_hours,
    likely_drop_zone, status
  ) values (
    p_match->>'id', p_match->>'lostItemId', p_match->>'foundItemId',
    (p_match->>'lostOwnerId')::uuid, (p_match->>'foundOwnerId')::uuid,
    p_match->'scores', coalesce(p_match->'attributeOverlap', '[]'::jsonb),
    coalesce(p_match->'attributeConflicts', '[]'::jsonb), p_match->>'explanation',
    (p_match->>'distanceKm')::double precision, (p_match->>'deltaHours')::double precision,
    p_match->>'likelyDropZone', p_match->>'status'
  )
  on conflict (id) do update set
    scores = excluded.scores,
    attribute_overlap = excluded.attribute_overlap,
    attribute_conflicts = excluded.attribute_conflicts,
    explanation = excluded.explanation,
    distance_km = excluded.distance_km,
    delta_hours = excluded.delta_hours,
    likely_drop_zone = excluded.likely_drop_zone,
    updated_at = now()
  returning * into saved;

  return saved;
end;
$$;

create or replace function public.find_nearest_vector_candidates(
  p_target_type text,
  p_category text,
  p_query_embedding text,
  p_limit integer
) returns table(item jsonb, vector_distance double precision)
language sql
stable
security invoker
set search_path = ''
as $$
  select to_jsonb(i) - 'embedding', (i.embedding <=> p_query_embedding::extensions.vector(768))::double precision
  from public.items as i
  where i.type = p_target_type
    and i.category = p_category
  order by i.embedding <=> p_query_embedding::extensions.vector(768)
  limit greatest(1, least(p_limit, 100));
$$;

alter table public.items enable row level security;
alter table public.private_item_details enable row level security;
alter table public.matches enable row level security;
alter table public.claims enable row level security;
alter table public.private_claim_secrets enable row level security;
alter table public.agent_events enable row level security;
alter table public.notifications enable row level security;

create policy "participants can read items"
  on public.items for select to authenticated
  using (auth.uid() = owner_id or status not in ('REJECTED'));
create policy "claim participants read matches"
  on public.matches for select to authenticated
  using (auth.uid() = lost_owner_id or auth.uid() = found_owner_id);
create policy "claim participants read claims"
  on public.claims for select to authenticated
  using (auth.uid() = claimant_id or auth.uid() = finder_id);
create policy "claim participants read agent events"
  on public.agent_events for select to authenticated
  using (exists (
    select 1 from public.claims c
    where c.id = claim_id and (auth.uid() = c.claimant_id or auth.uid() = c.finder_id)
  ));
create policy "users read own notifications"
  on public.notifications for select to authenticated
  using (auth.uid() = user_id);
create policy "users mark own notifications read"
  on public.notifications for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.private_item_details, public.private_claim_secrets from anon, authenticated;
revoke all on public.items, public.matches, public.claims, public.agent_events, public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read) on public.notifications to authenticated;

revoke all on function public.create_item_with_private_details(text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_item_with_private_details(text, jsonb, jsonb, text) to service_role;
revoke all on function public.find_nearest_vector_candidates(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.find_nearest_vector_candidates(text, text, text, integer) to service_role;
revoke all on function public.create_claim_with_secrets(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_claim_with_secrets(text, jsonb, jsonb) to service_role;
revoke all on function public.update_claim_verification(text, text, integer, text, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.update_claim_verification(text, text, integer, text, jsonb, text, jsonb) to service_role;
revoke all on function public.update_claim_review_status(text, text) from public, anon, authenticated;
grant execute on function public.update_claim_review_status(text, text) to service_role;
revoke all on function public.set_claim_handover(text, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.set_claim_handover(text, text, jsonb, text, text) to service_role;
revoke all on function public.mark_claim_recovered(text) from public, anon, authenticated;
grant execute on function public.mark_claim_recovered(text) to service_role;
revoke all on function public.upsert_match(jsonb) from public, anon, authenticated;
grant execute on function public.upsert_match(jsonb) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-photos', 'item-photos', false, 5242880, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/webp'];

alter table storage.objects enable row level security;
create policy "service role manages private item photos"
  on storage.objects for all to service_role
  using (bucket_id = 'item-photos')
  with check (bucket_id = 'item-photos');

alter publication supabase_realtime add table public.notifications;
