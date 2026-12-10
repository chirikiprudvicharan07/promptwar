# The Lost & Found Detective

An AI-powered Lost & Found platform that matches lost and found belongings using multimodal images, structured descriptions, timestamps, and geographic proximity, verifies ownership without leaking private clues, and orchestrates safe public handovers through a bounded, state-machine-enforced agent.

---

## Problem & Solution

**Problem:** Traditional lost-and-found boards either expose identifying details (allowing bad actors to claim items they do not own) or rely on manual keyword search that misses phrasing differences and photo clues.

**Solution:**

1. **Multimodal Intake + Privacy Split:** Gemini extracts structured attributes (`category`, `brand`, `colour`, `distinguishingMarks`, `visibleText`, `sensitiveDetails`) and caches a 768-dimension `gemini-embedding-2` vector once at intake. Sensitive details and raw found-item photos stay isolated in server-only Firestore subcollections and private Cloud Storage paths.
2. **Three-Stage Cost-Controlled Matching:**
   - **Stage 1:** Deterministic filter by opposite type, category, active status, Haversine distance (`<= 25 km`), and time window (found after lost, with 120-minute clock/recall tolerance).
   - **Stage 2:** Firestore Vector Search (`findNearest`, `COSINE`) on survivors.
   - **Stage 3:** Top-5 candidates sent to Gemini for visual + attribute comparison and a plain-language _"why this matched"_ breakdown.
   - **Scoring:** `0.35` semantic + `0.30` visual + `0.20` location + `0.15` time (automatically re-normalized when no photo is available; configured in [matching.ts](src/config/matching.ts)).
3. **Zero-Leakage Verification & Agentic Recovery:** A Gemini function-calling agent uses strictly allow-listed tools (`searchCandidates`, `compareItems`, `askClarifyingQuestion`, `createChallenge`, `notifyUser`, `proposeHandover`), while TypeScript code enforces every state transition, attempt cap (`3`), and verification confidence threshold.
4. **Safe Public Handover & Real-Time Alerts:** Suggests a staffed public venue near the midpoint, confirms recovery using a constant-time HMAC-SHA256 6-digit OTP (encrypted for the verified claimant only), and delivers alerts via Firestore `onSnapshot` + Firebase Cloud Messaging without sharing emails or phone numbers.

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
  UI --> Maps["Google Maps JS API (Lazy importLibrary)"]
  UI --> ClientFB["Firebase Client SDK (Google Auth, Firestore onSnapshot, FCM)"]

  API --> Auth["authService (Firebase ID Token + Ownership)"]
  API --> Rate["rateLimitService (Sliding Window)"]
  API --> Svc["Domain Services (item, matching, verification, handover, notification)"]

  Svc --> Domain["Pure Domain Layer (filters, scoring, stateMachine, verification, handover, schemas)"]
  Svc --> Repo["Repositories (Firestore, Storage, FCM)"]
  Svc --> AI["Gemini Adapters (@google/genai: gemini-3.8-flash & gemini-embedding-2)"]

  Repo --> FS["Cloud Firestore (Public Docs + Private Subcollections + 768-dim Vector Index)"]
  Repo --> GCS["Cloud Storage (EXIF-stripped WebP + Signed URLs)"]
  Repo --> FCM["Firebase Cloud Messaging"]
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

| Requirement                                         | Source Files                                                                                                                                                                         | Tests                                                                                                                    |
| :-------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| Report lost/found + EXIF-stripped uploads           | `src/app/report/page.tsx`, `src/components/ItemForm.tsx`, `src/lib/imageCompression.ts`, `src/lib/imageSanitizer.ts`, `src/app/api/uploads/route.ts`, `src/app/api/items/route.ts`   | `tests/unit/imageSanitizer.test.ts`, `tests/unit/schemas.test.ts`, `tests/integration/itemsAndUploads.test.ts`           |
| Gemini structured JSON extraction & embeddings      | `src/ai/extractItem.ts`, `src/ai/embedItem.ts`, `src/ai/promptSafety.ts`                                                                                                             | `tests/unit/promptSafety.test.ts`, `tests/integration/itemsAndUploads.test.ts`                                           |
| 3-stage matching pipeline & weight re-normalization | `src/config/matching.ts`, `src/domain/filters.ts`, `src/domain/scoring.ts`, `src/ai/compareItems.ts`, `src/services/matchingService.ts`, `src/components/MatchCard.tsx`              | `tests/unit/filters.test.ts`, `tests/unit/scoring.test.ts`, `tests/integration/matchingPipeline.test.ts`                 |
| Ownership verification & hidden attribute isolation | `src/domain/verification.ts`, `src/ai/verifyChallenge.ts`, `src/services/verificationService.ts`, `src/components/VerificationPanel.tsx`, `src/app/review/page.tsx`                  | `tests/unit/verification.test.ts`, `tests/integration/verificationAndAgent.test.ts`, `tests/rules/securityRules.test.ts` |
| Explicit state machine & bounded recovery agent     | `src/domain/stateMachine.ts`, `src/ai/recoveryAgent.ts`, `src/components/AgentTimeline.tsx`, `src/app/claims/[id]/page.tsx`                                                          | `tests/unit/stateMachine.test.ts`, `tests/integration/verificationAndAgent.test.ts`                                      |
| Safe public handover + 6-digit OTP                  | `src/domain/handover.ts`, `src/services/handoverService.ts`, `src/components/HandoverPanel.tsx`, `src/app/api/claims/[id]/handover/route.ts`                                         | `tests/unit/handover.test.ts`, `tests/integration/handoverAndNotifications.test.ts`, `tests/e2e/recovery-flow.spec.ts`   |
| Real-time inbox & FCM push notifications            | `src/services/notificationService.ts`, `src/repositories/notificationRepo.ts`, `src/app/inbox/page.tsx`, `src/app/api/notifications/fcm/route.ts`, `public/firebase-messaging-sw.js` | `tests/integration/handoverAndNotifications.test.ts`                                                                     |
| Auth, security rules, rate limits, headers          | `src/services/authService.ts`, `src/services/rateLimitService.ts`, `firestore.rules`, `storage.rules`, `next.config.ts`                                                              | `tests/unit/rateLimit.test.ts`, `tests/integration/healthAndAuth.test.ts`, `tests/rules/securityRules.test.ts`           |
| WCAG 2.2 AA & accessible map alternative            | `src/components/LocationPicker.tsx`, `src/app/globals.css`, `src/app/layout.tsx`                                                                                                     | `tests/e2e/smoke-a11y.spec.ts`, `tests/e2e/recovery-flow.spec.ts`                                                        |
| Detective Case File                                 | `src/domain/caseFile.ts`, `src/services/caseFileService.ts`, `src/app/api/matches/[id]/case-file/route.ts`, `src/app/matches/[id]/page.tsx`                                          | `tests/unit/caseFile.test.ts`, `tests/integration/caseFileAndClarify.test.ts`                                            |
| Best Separating Question & Re-ranking               | `src/domain/bestQuestion.ts`, `src/services/clarifyService.ts`, `src/app/api/items/[id]/clarify/route.ts`, `src/components/BestQuestionCard.tsx`                                     | `tests/unit/bestQuestion.test.ts`, `tests/integration/caseFileAndClarify.test.ts`                                        |
| Route-Aware Journey Search                          | `src/domain/routeScoring.ts`, `src/components/RouteStopsEditor.tsx`, `src/services/matchingService.ts`                                                                               | `tests/unit/routeScoring.test.ts`                                                                                        |
| Stateless Local-Language Voice Reporting            | `src/ai/transcribeVoiceReport.ts`, `src/app/api/voice-report/route.ts`, `src/components/VoiceRecorderPanel.tsx`                                                                      | `tests/integration/voiceReport.test.ts`                                                                                  |
| Fraud Shield & 2-Minute Guided Demo                 | `src/domain/fraudShield.ts`, `src/services/verificationService.ts`, `src/app/review/page.tsx`, `src/components/GuidedDemoPanel.tsx`                                                  | `tests/unit/fraudShield.test.ts`                                                                                         |

---

## Google Services Used

| Google Service                               | Concrete Role in App                                                                                                                                                                        |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Gemini API (`@google/genai`)**             | Multimodal structured item extraction (`gemini-3.8-flash` via `GEMINI_FLASH_MODEL`), top-5 item comparison, challenge generation/grading, and allow-listed function-calling recovery agent. |
| **Gemini Embeddings (`gemini-embedding-2`)** | Generates 768-dimensional unified multimodal embeddings cached on item documents at intake.                                                                                                 |
| **Cloud Firestore + Vector Search**          | Stores public catalog docs, isolated `private/*` subcollections, agent timelines, real-time notification inbox (`onSnapshot`), and runs pre-filtered `COSINE` `findNearest` vector queries. |
| **Firebase Authentication**                  | Verifies Google Sign-In users on the client and enforces ID token verification (`verifyIdToken`) on every protected API route.                                                              |
| **Firebase Cloud Storage**                   | Stores server-sanitized WebP photos behind deny-all rules, served exclusively via short-lived signed URLs (withheld for `FOUND` items until `VERIFIED`).                                    |
| **Firebase Cloud Messaging (FCM)**           | Registers device push tokens and dispatches background push alerts via `firebase-admin/messaging` + service worker.                                                                         |
| **Google Maps Platform**                     | Lazy-loaded interactive pin picker via `@googlemaps/js-api-loader` (`importLibrary`), paired with a full keyboard/screen-reader text & coordinate alternative.                              |
| **Google Cloud Run & Secret Manager**        | Single-container Next.js standalone deployment (`Dockerfile`, `cloudbuild.yaml`) binding `GEMINI_API_KEY`, `APP_SECRET_PEPPER`, and `FIREBASE_SERVICE_ACCOUNT_JSON` from Secret Manager.    |

---

## Security Decisions

1. **Zero-Leakage Private Subcollections:** `items/{id}/private/details` and `claims/{id}/private/secrets` are denied (`allow read, write: if false;`) in `firestore.rules` and accessed only via Firebase Admin SDK on the server.
2. **No Direct Client Storage Reads/Writes:** `storage.rules` denies all client access. Uploads go through `POST /api/uploads` (magic-byte check + 5 MB limit + `sharp` WebP re-encoding that strips EXIF GPS/camera metadata), and `FOUND` item signed URLs are withheld until `VERIFIED`.
3. **Prompt Injection Defense:** User text, descriptions, and answers are wrapped in `<untrusted_data>` XML delimiters with closing-tag escaping (`src/ai/promptSafety.ts`), and Gemini is instructed to treat both text and OCR text inside images strictly as inert data. Code—not the LLM—executes state transitions, permissions, and verification thresholds.
4. **Zero Cross-User PII:** Emails and phone numbers are never stored in item/match/claim records or returned in API responses. Handover uses safe public venues and HMAC-SHA256 6-digit OTPs verified in constant time.
5. **Security Headers & Rate Limiting:** `next.config.ts` enforces CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Strict-Transport-Security`. `rateLimitService.ts` throttles extraction, matching, upload, and verification endpoints.

---

## Accessibility (WCAG 2.2 AA)

- Semantic HTML landmarks (`<header>`, `<nav>`, `<main id="main-content">`, `<footer>`), skip-to-content link, and labelled form controls (`htmlFor` + `aria-describedby`).
- Visible high-contrast `:focus-visible` outlines and `prefers-reduced-motion` CSS + Tailwind `motion-reduce:` support.
- `aria-live="polite"` status regions for upload/AI progress, `AgentTimeline`, and notification inbox updates.
- Gemini-generated `imageAltText` for every uploaded item photo.
- Full text alternative to Google Maps (landmark preset dropdown, place description, latitude/longitude inputs, and optional device GPS button).
- Verified with `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`).

---

## Setup, Testing & Deployment

### 1. Local Setup

```bash
cp .env.example .env.local
# Fill in GEMINI_API_KEY, FIREBASE_*, NEXT_PUBLIC_FIREBASE_*, and NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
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

### 3. Firebase Console / Emulator Setup

1. Deploy security rules & composite/vector indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
2. To run security rules tests against the local Firebase Emulator:
   ```bash
   firebase emulators:start --only firestore,storage,auth
   npm run test:rules
   ```
3. Seed realistic demo cases (1 clear match, 1 near miss, 1 fraudulent claim):
   ```bash
   SEED_LOSER_UID=<uid> SEED_FINDER_UID=<uid> npm run seed
   ```
   Or sign in with Google in the UI and click **"Load Sample Judge Cases"** on the Case Board (`ENABLE_DEMO_ROLE_SWITCH=true`) to test both Loser and Finder roles from one account.

### 4. Google Cloud Run & Secret Manager Deployment

1. Store secrets in Secret Manager:
   ```bash
   gcloud secrets create GEMINI_API_KEY --replication-policy="automatic"
   gcloud secrets create APP_SECRET_PEPPER --replication-policy="automatic"
   gcloud secrets create FIREBASE_SERVICE_ACCOUNT_JSON --replication-policy="automatic"
   ```
2. Restrict `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` in Google Cloud Console by HTTP referrer (`https://<your-cloud-run-url>/*`) and limit it to **Maps JavaScript API** only.
3. Deploy via Cloud Build:
   ```bash
   gcloud builds submit --config cloudbuild.yaml \
     --substitutions=_NEXT_PUBLIC_FIREBASE_API_KEY="...",_NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="...",_NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="...",_NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="...",_NEXT_PUBLIC_FIREBASE_APP_ID="...",_NEXT_PUBLIC_FIREBASE_VAPID_KEY="...",_NEXT_PUBLIC_GOOGLE_MAPS_API_KEY="..."
   ```

---

## Assumptions & Honest Limitations

- **In-Memory Rate Limiter:** `rateLimitService.ts` uses an in-process sliding window per Cloud Run container instance. For multi-instance strict global throttling at scale, back it with Redis/Memorystore or Cloud Armor.
- **Vector Search Index Dependency:** Stage 2 (`findNearest`) requires the Firestore 768-dimension vector index in `firestore.indexes.json` to be deployed on a live Firestore database; the Firestore Local Emulator has limited vector index parity compared to production Firestore.
- **Live Key Requirement:** Real AI extraction, embeddings, Google Sign-In, FCM push, and Map rendering require valid project credentials in `.env.local` or Secret Manager; automated Vitest integration and Playwright E2E suites mock external Google APIs at the adapter/network boundary for deterministic CI execution.
