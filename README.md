# The Lost & Found Detective

An AI-powered Lost & Found platform that matches lost and found belongings using multimodal images, structured descriptions, timestamps, and geographic proximity, verifies ownership without leaking private clues, and orchestrates safe public handovers through a bounded, state-machine-enforced agent.

---

## Problem & Solution

**Problem:** Traditional lost-and-found boards either expose identifying details (allowing bad actors to claim items they do not own) or rely on manual keyword search that misses phrasing differences and photo clues.

**Solution:**

1. **Multimodal Intake + Privacy Split:** Gemini extracts structured attributes (`category`, `brand`, `colour`, `distinguishingMarks`, `visibleText`, `sensitiveDetails`) and caches a 768-dimension `gemini-embedding-2` vector once at intake. Sensitive details are isolated in server-only PostgreSQL tables and raw found-item photos in a private Supabase Storage bucket.
2. **Three-Stage Cost-Controlled Matching:**
   - **Stage 1:** Deterministic filter by opposite type, category, active status, Haversine distance (`<= 25 km`), and time window (found after lost, with 120-minute clock/recall tolerance).
   - **Stage 2:** PostgreSQL `pgvector` cosine search on category/type candidates.
   - **Stage 3:** Top-5 candidates sent to Gemini for visual + attribute comparison and a plain-language _"why this matched"_ breakdown.
   - **Scoring:** `0.35` semantic + `0.30` visual + `0.20` location + `0.15` time (automatically re-normalized when no photo is available; configured in [matching.ts](src/config/matching.ts)).
3. **Zero-Leakage Verification & Agentic Recovery:** A Gemini function-calling agent uses strictly allow-listed tools (`searchCandidates`, `compareItems`, `askClarifyingQuestion`, `createChallenge`, `notifyUser`, `proposeHandover`), while TypeScript code enforces every state transition, attempt cap (`3`), and verification confidence threshold.
4. **Safe Public Handover & Real-Time Alerts:** Suggests a staffed public venue near the midpoint, confirms recovery using a constant-time HMAC-SHA256 6-digit OTP (encrypted for the verified claimant only), and delivers inbox alerts with Supabase Realtime without sharing emails or phone numbers.

---

## What Makes This Different

1. **Detective Case File (`/matches/[id]`):** Every candidate match builds a deterministic evidence dossier—**Evidence For**, **Evidence Against**, **Missing Clues**, **Score Breakdown**, and **Case Timeline**—directly from stored match and event records (never hallucinated prose), while keeping hidden verification clues sealed on the server.
2. **Best Separating Question (`/api/items/[id]/clarify`):** When top candidates score within 12% or confidence is medium, `selectBestSeparatingQuestion` picks the single non-sensitive public attribute (`colour`, `brand`, `location`, or `timeframe`) that best splits the candidates, excludes any attribute overlapping reserved verification clues, and deterministically re-ranks matches with exact before/after confidence deltas.
3. **Route-Aware Journey Search (`src/domain/routeScoring.ts`):** Owners can list ordered stops visited with rough times (via accessible text list—no map required). Matching scores found items against every stop and intermediate path segment using point-to-segment distance and timestamp checks in pure code (zero extra AI calls) and highlights the most likely drop zone.
4. **Stateless Local-Language Voice Reporting (`/api/voice-report`):** Users can speak in any language via browser recording or audio upload; Gemini transcribes and translates the report into editable English fields for review before submission, and the audio buffer is zeroed out in memory and never stored.
5. **Fraud Shield (`src/domain/fraudShield.ts`):** Deterministically flags repeated failed claims, claims spread across 3+ unrelated items/categories, and answers copying public listing text—routing flagged claims to `NEEDS_REVIEW` with clear explanations for human reviewers without ever auto-banning anyone.

---

## Architecture Diagram

```mermaid
flowchart LR
  UI["Next.js App Router UI (WCAG 2.2 AA)"] --> API["Next.js Route Handlers (/api/*)"]
  UI --> Maps["Leaflet + OpenStreetMap tiles"]
  UI --> ClientSB["Supabase Auth + Realtime"]

  API --> Auth["authService (Supabase access-token verification + Ownership)"]
  API --> Rate["rateLimitService (Sliding Window)"]
  API --> Svc["Domain Services (item, matching, verification, handover, notification)"]

  Svc --> Domain["Pure Domain Layer (filters, scoring, stateMachine, verification, handover, schemas)"]
  Svc --> Repo["Repositories (PostgreSQL, Storage)"]
  Svc --> AI["Gemini Adapters (@google/genai: gemini-3.8-flash & gemini-embedding-2)"]

  Repo --> DB["Supabase PostgreSQL (RLS + private tables + pgvector HNSW)"]
  Repo --> Storage["Private Supabase Storage (EXIF-stripped WebP + signed URLs)"]
```

---

## Recovery Agent State Diagram

```mermaid
stateDiagram-v2
  [*] --> REPORTED
  REPORTED --> MATCHING : SYSTEM
  REPORTED --> EXPIRED : SYSTEM
  MATCHING --> MATCH_FOUND : SYSTEM
  MATCHING --> REPORTED : SYSTEM (no matches yet)
  MATCHING --> EXPIRED : SYSTEM
  MATCH_FOUND --> CLAIMED : LOSER / SYSTEM
  MATCH_FOUND --> EXPIRED : SYSTEM
  CLAIMED --> VERIFYING : SYSTEM
  CLAIMED --> REJECTED : SYSTEM
  VERIFYING --> VERIFIED : SYSTEM (confidence >= 0.78)
  VERIFYING --> NEEDS_REVIEW : SYSTEM (0.45 <= confidence < 0.78)
  VERIFYING --> VERIFYING : SYSTEM (retry < 3 attempts)
  VERIFYING --> REJECTED : SYSTEM (attempts == 3)
  NEEDS_REVIEW --> VERIFIED : FINDER / REVIEWER
  NEEDS_REVIEW --> REJECTED : FINDER / REVIEWER
  VERIFIED --> HANDOVER_SCHEDULED : FINDER / LOSER
  HANDOVER_SCHEDULED --> RECOVERED : FINDER (6-digit OTP confirmed)
  HANDOVER_SCHEDULED --> NEEDS_REVIEW : SYSTEM / REVIEWER
  RECOVERED --> [*]
  REJECTED --> [*]
  EXPIRED --> [*]
```

---

## Requirements Traceability

| Requirement                                         | Source Files                                                                                                                                                                       | Tests                                                                                                                        |
| :-------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| Report lost/found + EXIF-stripped uploads           | `src/app/report/page.tsx`, `src/components/ItemForm.tsx`, `src/lib/imageCompression.ts`, `src/lib/imageSanitizer.ts`, `src/app/api/uploads/route.ts`, `src/app/api/items/route.ts` | `tests/unit/imageSanitizer.test.ts`, `tests/unit/schemas.test.ts`, `tests/integration/itemsAndUploads.test.ts`               |
| Gemini structured JSON extraction & embeddings      | `src/ai/extractItem.ts`, `src/ai/embedItem.ts`, `src/ai/promptSafety.ts`                                                                                                           | `tests/unit/promptSafety.test.ts`, `tests/integration/itemsAndUploads.test.ts`                                               |
| 3-stage matching pipeline & weight re-normalization | `src/config/matching.ts`, `src/domain/filters.ts`, `src/domain/scoring.ts`, `src/ai/compareItems.ts`, `src/services/matchingService.ts`, `src/components/MatchCard.tsx`            | `tests/unit/filters.test.ts`, `tests/unit/scoring.test.ts`, `tests/integration/matchingPipeline.test.ts`                     |
| Ownership verification & hidden attribute isolation | `src/domain/verification.ts`, `src/ai/verifyChallenge.ts`, `src/services/verificationService.ts`, `src/components/VerificationPanel.tsx`, `src/app/review/page.tsx`                | `tests/unit/verification.test.ts`, `tests/integration/verificationAndAgent.test.ts`, `tests/rules/supabaseMigration.test.ts` |
| Explicit state machine & bounded recovery agent     | `src/domain/stateMachine.ts`, `src/ai/recoveryAgent.ts`, `src/components/AgentTimeline.tsx`, `src/app/claims/[id]/page.tsx`                                                        | `tests/unit/stateMachine.test.ts`, `tests/integration/verificationAndAgent.test.ts`                                          |
| Safe public handover + 6-digit OTP                  | `src/domain/handover.ts`, `src/services/handoverService.ts`, `src/components/HandoverPanel.tsx`, `src/app/api/claims/[id]/handover/route.ts`                                       | `tests/unit/handover.test.ts`, `tests/integration/handoverAndNotifications.test.ts`, `tests/e2e/recovery-flow.spec.ts`       |
| Real-time inbox                                     | `src/services/notificationService.ts`, `src/repositories/notificationRepo.ts`, `src/app/inbox/page.tsx`                                                                            | `tests/integration/handoverAndNotifications.test.ts`                                                                         |
| Auth, database/storage RLS, rate limits, headers    | `src/services/authService.ts`, `src/services/rateLimitService.ts`, `supabase/migrations/`, `next.config.ts`                                                                        | `tests/unit/rateLimit.test.ts`, `tests/integration/healthAndAuth.test.ts`, `tests/rules/supabaseMigration.test.ts`           |
| WCAG 2.2 AA & accessible map alternative            | `src/components/LocationPicker.tsx`, `src/app/globals.css`, `src/app/layout.tsx`                                                                                                   | `tests/e2e/smoke-a11y.spec.ts`, `tests/e2e/recovery-flow.spec.ts`                                                            |
| Detective Case File                                 | `src/domain/caseFile.ts`, `src/services/caseFileService.ts`, `src/app/api/matches/[id]/case-file/route.ts`, `src/app/matches/[id]/page.tsx`                                        | `tests/unit/caseFile.test.ts`, `tests/integration/caseFileAndClarify.test.ts`                                                |
| Best Separating Question & Re-ranking               | `src/domain/bestQuestion.ts`, `src/services/clarifyService.ts`, `src/app/api/items/[id]/clarify/route.ts`, `src/components/BestQuestionCard.tsx`                                   | `tests/unit/bestQuestion.test.ts`, `tests/integration/caseFileAndClarify.test.ts`                                            |
| Route-Aware Journey Search                          | `src/domain/routeScoring.ts`, `src/components/RouteStopsEditor.tsx`, `src/services/matchingService.ts`                                                                             | `tests/unit/routeScoring.test.ts`                                                                                            |
| Stateless Local-Language Voice Reporting            | `src/ai/transcribeVoiceReport.ts`, `src/app/api/voice-report/route.ts`, `src/components/VoiceRecorderPanel.tsx`                                                                    | `tests/integration/voiceReport.test.ts`                                                                                      |
| Fraud Shield & 2-Minute Guided Demo                 | `src/domain/fraudShield.ts`, `src/services/verificationService.ts`, `src/app/review/page.tsx`, `src/components/GuidedDemoPanel.tsx`                                                | `tests/unit/fraudShield.test.ts`                                                                                             |

---

## Google Services Used

| Google Service                               | Concrete Role in App                                                                                                                                                                        |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Gemini API (`@google/genai`)**             | Multimodal structured item extraction (`gemini-3.8-flash` via `GEMINI_FLASH_MODEL`), top-5 item comparison, challenge generation/grading, and allow-listed function-calling recovery agent. |
| **Gemini Embeddings (`gemini-embedding-2`)** | Generates 768-dimensional unified multimodal embeddings cached on item documents at intake.                                                                                                 |
| **Supabase PostgreSQL + pgvector**           | Stores app data, isolates private details, and runs cosine-similarity vector queries with a 768-dimensional HNSW index.                                                                     |
| **Supabase Auth**                            | Google OAuth sign-in and verified access-token validation on protected API routes.                                                                                                          |
| **Supabase Storage**                         | Stores server-sanitized WebP photos in a private bucket, served via short-lived signed URLs only when authorized.                                                                           |
| **Supabase Realtime**                        | Streams authenticated users' inbox notifications from Postgres Changes.                                                                                                                     |
| **OpenStreetMap**                            | Interactive Leaflet map with OpenStreetMap tiles and attribution; no API key required.                                                                                                      |
| **Google Cloud Run & Secret Manager**        | Single-container Next.js standalone deployment binding Gemini, Supabase server key, and OTP pepper secrets at runtime.                                                                      |

---

## Security Decisions

1. **Zero-Leakage Private Tables:** `private_item_details` and `private_claim_secrets` have RLS enabled, no grants for client roles, and are accessed only with the server-only Supabase service-role client.
2. **No Direct Client Storage Reads/Writes:** The `item-photos` bucket is private. Uploads go through `POST /api/uploads` (magic-byte check + 5 MB limit + `sharp` WebP re-encoding that strips EXIF GPS/camera metadata), and `FOUND` item signed URLs are withheld until `VERIFIED`.
3. **Prompt Injection Defense:** User text, descriptions, and answers are wrapped in `<untrusted_data>` XML delimiters with closing-tag escaping (`src/ai/promptSafety.ts`), and Gemini is instructed to treat both text and OCR text inside images strictly as inert data. Code—not the LLM—executes state transitions, permissions, and verification thresholds.
4. **Zero Cross-User PII:** Emails and phone numbers are never stored in item/match/claim records or returned in API responses. Handover uses safe public venues and HMAC-SHA256 6-digit OTPs verified in constant time.
5. **Security Headers & Rate Limiting:** `next.config.ts` enforces CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Strict-Transport-Security`. `rateLimitService.ts` throttles extraction, matching, upload, and verification endpoints.

---

## Accessibility (WCAG 2.2 AA)

- Semantic HTML landmarks (`<header>`, `<nav>`, `<main id="main-content">`, `<footer>`), skip-to-content link, and labelled form controls (`htmlFor` + `aria-describedby`).
- Visible high-contrast `:focus-visible` outlines and `prefers-reduced-motion` CSS + Tailwind `motion-reduce:` support.
- `aria-live="polite"` status regions for upload/AI progress, `AgentTimeline`, and notification inbox updates.
- Gemini-generated `imageAltText` for every uploaded item photo.
- Accessible Leaflet/OpenStreetMap picker with place description, latitude/longitude inputs, landmark examples, and device GPS button.
- Device location requests a fresh high-accuracy fix; the reported accuracy radius is shown, and reports require an explicit location choice instead of silently defaulting to a fixed city coordinate. Device/browser accuracy still varies.
- Verified with `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`).

---

## Setup, Testing & Deployment

### 1. Local Setup

```bash
cp .env.example .env.local
# Fill in the Supabase, Gemini, and pepper values documented in .env.example
npm ci
```

### 2. Quality & Test Commands

```bash
npm run lint           # ESLint (no explicit any)
npm run format:check   # Prettier check
npm run typecheck      # TypeScript strict check
npm run test:coverage  # Unit & integration tests (>= 80% domain coverage)
npm run test:e2e       # Playwright full lifecycle E2E + axe WCAG 2.2 AA checks
npm run build          # Next.js production standalone build
```

### 3. Supabase Project Setup

1. Create a Supabase project and enable **Authentication → Providers → Email**. Set the **Site URL** to `https://lost-and-found-detective-roan.vercel.app` and add `https://lost-and-found-detective-roan.vercel.app/auth` plus `http://localhost:3000/auth` to **Authentication → URL Configuration → Redirect URLs**. Confirmation emails always target `NEXT_PUBLIC_SITE_URL`; local sign-up therefore returns to production by default. Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env.local` only when intentionally testing the entire confirmation flow locally.
2. Apply the schema and policies:
   ```bash
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```
3. Configure the project's URL, public anon/publishable key, server-only service-role key, Gemini API key, and a random `APP_SECRET_PEPPER` in `.env.local` using `.env.example` as the template. Never expose the service-role key, Gemini key, or pepper to browser code. Production requires `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `APP_SECRET_PEPPER` in addition to the public Supabase URL/key.
   For Vercel, add those four server-only variables under **Project Settings → Environment Variables** for Production (and Preview if needed). The public URL/key are already configured for this project; do not replace them with service-role secrets.
4. Create an account with the email/password form in the app to submit real reports. If email confirmation is enabled, verify the address before signing in. The service-role key and Gemini API key must be configured on the server for storage, extraction, embeddings, and database writes.
5. Seed realistic demo cases (1 clear match, 1 near miss, 1 fraudulent claim):
   ```bash
   SEED_LOSER_UID=<uid> SEED_FINDER_UID=<uid> npm run seed
   ```
   The homepage includes a **judge walkthrough** with Owner, Finder, and Reviewer sample personas. These personas are illustrative labels only, not accounts; create real Supabase users for database-backed reports.

### 4. Google Cloud Run & Secret Manager Deployment

1. Store secrets in Secret Manager:
   ```bash
   gcloud secrets create GEMINI_API_KEY --replication-policy="automatic"
   gcloud secrets create APP_SECRET_PEPPER --replication-policy="automatic"
   gcloud secrets create SUPABASE_SERVICE_ROLE_KEY --replication-policy="automatic"
   ```
   Configure the Supabase URL and public anon key as deployment variables, and the service-role key only as a server runtime secret.
2. Deploy via Cloud Build:
   ```bash
   gcloud builds submit --config cloudbuild.yaml \
     --substitutions=_SUPABASE_URL="https://<project-ref>.supabase.co",_NEXT_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co",_NEXT_PUBLIC_SUPABASE_ANON_KEY="..."
   ```

---

## Assumptions & Honest Limitations

- **In-Memory Rate Limiter:** `rateLimitService.ts` uses an in-process sliding window per Cloud Run container instance. For multi-instance strict global throttling at scale, back it with Redis/Memorystore or Cloud Armor.
- **Vector Search Index Dependency:** Similarity search requires the migration's pgvector extension and HNSW index to be applied to the Supabase database.
- **Live Key Requirement:** Real AI extraction, embeddings, and Supabase database/storage/realtime require valid project credentials in `.env.local`, Vercel environment variables, or Secret Manager; map tiles are served by OpenStreetMap and require network access but no app API key. Automated tests mock external services at the adapter/network boundary for deterministic CI execution.
- **Push notifications:** Browser push/FCM has been retired; inbox notifications are delivered in-app through Supabase Realtime.
- **Judge demo personas:** The homepage shows fictional owner/finder/reviewer identities using reserved `example.com` addresses. Choose a persona in the header to change the displayed sample email. These are labels only—not Supabase accounts or login credentials.
