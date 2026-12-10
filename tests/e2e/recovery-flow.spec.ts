import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

test.describe("Full Recovery Lifecycle E2E (with failure cases & WCAG 2.2 AA)", () => {
  test("report lost -> report found -> match -> verify -> handover -> recover", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).__E2E_MOCK_USER__ = {
        uid: "judge-user-1",
        displayName: "Judge Detective",
        token: "e2e-judge-token",
      };
    });

    let currentClaimStatus = "VERIFYING";
    let attemptsUsed = 0;
    const lostItemId = "lost-wallet-e2e";
    const foundItemId = "found-wallet-e2e";
    const matchId = `${lostItemId}_${foundItemId}`;
    const claimId = "claim-e2e-1";

    const lostItem = {
      id: lostItemId,
      ownerId: "judge-user-1",
      type: "LOST",
      status: "MATCH_FOUND",
      category: "WALLET_ID",
      title: "Navy Bellroy Leather Wallet",
      description: "Lost at Central Transit Hub with green metro card inside.",
      occurredAt: "2026-12-09T10:00:00Z",
      location: { lat: 37.7897, lng: -122.4014, label: "Central Transit Hub — Main Concourse" },
      photo: null,
      publicAttributes: {
        category: "WALLET_ID",
        brand: "Bellroy",
        colour: "Navy Blue",
        publicSummary: "Navy leather wallet lost at Central Transit Hub.",
      },
      createdAt: "2026-12-09T10:05:00Z",
      updatedAt: "2026-12-09T10:05:00Z",
    };

    const foundItem = {
      ...lostItem,
      id: foundItemId,
      type: "FOUND",
      title: "Dark Blue Leather Wallet",
      photo: {
        hasPhoto: true,
        altText: "Navy leather bifold wallet",
        signedUrl: null,
      },
      publicAttributes: {
        category: "WALLET_ID",
        brand: "Bellroy",
        colour: "Navy Blue",
        publicSummary: "Navy Bellroy wallet found near Gate B.",
      },
    };

    const matchRecord = {
      id: matchId,
      lostItemId,
      foundItemId,
      lostOwnerId: "judge-user-1",
      foundOwnerId: "judge-user-1",
      scores: {
        semantic: 0.94,
        visual: null,
        location: 1,
        time: 0.98,
        total: 0.96,
        weightsUsed: { semantic: 0.5, visual: 0, location: 0.2857, time: 0.2143 },
      },
      attributeOverlap: ["Bellroy brand", "Navy Blue", "Central Transit Hub"],
      attributeConflicts: [],
      explanation: "Strong semantic, brand, and proximity match at Central Transit Hub.",
      distanceKm: 0.03,
      deltaHours: 2,
      status: "OPEN",
      createdAt: "2026-12-09T12:00:00Z",
      updatedAt: "2026-12-09T12:00:00Z",
    };

    await page.route("**/api/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;

      if (path === "/api/health" && req.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "ok",
            capabilities: { reportSubmissionReady: true },
          }),
        });
      }

      if (path === "/api/uploads" && req.method() === "POST") {
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            storagePath: "items/judge-user-1/up-e2e/photo.webp",
            mimeType: "image/webp",
          }),
        });
      }

      if (path === "/api/items" && req.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ items: [lostItem, foundItem], nextCursor: null }),
        });
      }

      if (path === "/api/items" && req.method() === "POST") {
        const body = req.postDataJSON() as { type: string };
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({ item: body.type === "LOST" ? lostItem : foundItem }),
        });
      }

      if (path === `/api/items/${lostItemId}` || path === `/api/items/${foundItemId}`) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ item: path.endsWith(lostItemId) ? lostItem : foundItem }),
        });
      }

      if (path.endsWith("/clarify") && req.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            question: {
              shouldAsk: false,
              attributeKey: null,
              prompt: null,
              reason: "The E2E match is already high confidence.",
            },
          }),
        });
      }

      if (path.endsWith("/matches")) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ matches: [matchRecord] }),
        });
      }

      if (path === "/api/claims" && req.method() === "POST") {
        return route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            claim: {
              id: claimId,
              matchId,
              lostItemId,
              foundItemId,
              claimantId: "judge-user-1",
              finderId: "judge-user-1",
              status: "VERIFYING",
              attemptsUsed: 0,
              questions: [
                { id: "q1", prompt: "What colour is the transit card inside?" },
                { id: "q2", prompt: "What initials appear on the ID?" },
              ],
              lastConfidenceBand: null,
              handover: null,
              idempotencyKeys: [],
              createdAt: "2026-12-09T12:00:00Z",
              updatedAt: "2026-12-09T12:00:00Z",
            },
            timeline: [],
            foundPhotoUrl: null,
            claimantHandoverOtp: null,
          }),
        });
      }

      if (path === `/api/claims/${claimId}` && req.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            claim: {
              id: claimId,
              matchId,
              lostItemId,
              foundItemId,
              claimantId: "judge-user-1",
              finderId: "judge-user-1",
              status: currentClaimStatus,
              attemptsUsed,
              questions: [
                { id: "q1", prompt: "What colour is the transit card inside?" },
                { id: "q2", prompt: "What initials appear on the ID?" },
              ],
              lastConfidenceBand: currentClaimStatus === "VERIFYING" ? "LOW" : "HIGH",
              handover:
                currentClaimStatus === "HANDOVER_SCHEDULED" || currentClaimStatus === "RECOVERED"
                  ? {
                      venueName: "Central Transit Security & Lost Property Desk",
                      venueAddress: "Main Concourse Level 1, Gate B Information Booth",
                      lat: 37.7897,
                      lng: -122.4014,
                      scheduledWindow: "Tomorrow 12:00 PM – 1:00 PM",
                      otpExpiresAt: "2026-12-12T12:00:00Z",
                    }
                  : null,
              idempotencyKeys: [],
              createdAt: "2026-12-09T12:00:00Z",
              updatedAt: "2026-12-09T12:00:00Z",
            },
            timeline: [
              {
                id: "ev-1",
                step: 1,
                toolName: "createChallenge",
                summary: "Prepared 2 hidden-attribute verification questions.",
                fromState: "CLAIMED",
                toState: "VERIFYING",
                createdAt: "2026-12-09T12:01:00Z",
              },
            ],
            foundPhotoUrl: null,
            claimantHandoverOtp: currentClaimStatus === "HANDOVER_SCHEDULED" ? "482910" : null,
          }),
        });
      }

      if (path === `/api/claims/${claimId}/verify` && req.method() === "POST") {
        const body = req.postDataJSON() as {
          answers: Array<{ questionId: string; answer: string }>;
        };
        attemptsUsed += 1;
        const answersByQuestionId = new Map(
          body.answers.map(({ questionId, answer }) => [questionId, answer.trim().toLowerCase()])
        );
        const answersCorrect =
          answersByQuestionId.get("q1")?.includes("green metro card") &&
          answersByQuestionId.get("q2") === "a.p.";
        currentClaimStatus = answersCorrect ? "VERIFIED" : "VERIFYING";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            claim: {
              id: claimId,
              matchId,
              lostItemId,
              foundItemId,
              claimantId: "judge-user-1",
              finderId: "judge-user-1",
              status: currentClaimStatus,
              attemptsUsed,
              questions: [
                { id: "q1", prompt: "What colour is the transit card inside?" },
                { id: "q2", prompt: "What initials appear on the ID?" },
              ],
              lastConfidenceBand: currentClaimStatus === "VERIFIED" ? "HIGH" : "LOW",
              handover: null,
              idempotencyKeys: [],
              createdAt: "2026-12-09T12:00:00Z",
              updatedAt: "2026-12-09T12:05:00Z",
            },
            timeline: [
              {
                id: "ev-2",
                step: 2,
                toolName: "stateTransition",
                summary: `Graded attempt #${attemptsUsed} -> ${currentClaimStatus}`,
                fromState: "VERIFYING",
                toState: currentClaimStatus,
                createdAt: "2026-12-09T12:05:00Z",
              },
            ],
            foundPhotoUrl: null,
            claimantHandoverOtp: null,
          }),
        });
      }

      if (path === `/api/claims/${claimId}/handover` && req.method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            suggestion: {
              venueName: "Central Transit Security & Lost Property Desk",
              venueAddress: "Main Concourse Level 1, Gate B Information Booth",
              lat: 37.7897,
              lng: -122.4014,
            },
          }),
        });
      }

      if (path === `/api/claims/${claimId}/handover` && req.method() === "POST") {
        currentClaimStatus = "HANDOVER_SCHEDULED";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true }),
        });
      }

      if (path === `/api/claims/${claimId}/handover` && req.method() === "PATCH") {
        const body = req.postDataJSON() as { otpCode: string };
        if (body.otpCode !== "482910") {
          return route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({ error: { message: "Invalid one-time handover code." } }),
          });
        }
        currentClaimStatus = "RECOVERED";
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ ok: true }),
        });
      }

      return route.fulfill({
        status: 501,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            message: `Unexpected API request in E2E test: ${req.method()} ${path}`,
          },
        }),
      });
    });

    // 1. Report LOST item
    await page.goto("/report?type=LOST");
    await page
      .getByLabel(/example landmark preset/i)
      .selectOption("Central Transit Hub — Main Concourse");
    await page.getByLabel(/short title/i).fill("Navy Bellroy Leather Wallet");
    await page
      .getByLabel(/detailed description/i)
      .fill("Lost near Central Transit Hub with green metro card inside.");
    await page.getByRole("button", { name: /submit report/i }).click();
    await expect(page).toHaveURL(new RegExp(`/items/${lostItemId}`));

    // 2. Report FOUND item — failure case first (missing required photo), then upload & submit
    await page.goto("/report?type=FOUND");
    await page
      .getByLabel(/example landmark preset/i)
      .selectOption("Central Transit Hub — Main Concourse");
    await page.getByLabel(/short title/i).fill("Dark Blue Leather Wallet");
    await page
      .getByLabel(/detailed description/i)
      .fill("Found on bench outside Gate B ticket counter.");
    await page.getByRole("button", { name: /submit report/i }).click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(
      /photo is required/i
    );

    await page.getByLabel(/item photo/i).setInputFiles({
      name: "wallet.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await page.getByRole("button", { name: /submit report/i }).click();
    await expect(page).toHaveURL(new RegExp(`/items/${foundItemId}`));

    // 3. Open lost item and verify match + claim
    await page.goto(`/items/${lostItemId}`);
    await expect(page.getByText(/96% Match Confidence/i)).toBeVisible();
    await page.getByRole("button", { name: /claim & verify ownership/i }).click();
    await expect(page).toHaveURL(new RegExp(`/claims/${claimId}`));

    // 4. Failure case: correct first answer but wrong second answer must not verify ownership.
    await page.getByLabel(/question 1/i).fill("Green metro card");
    await page.getByLabel(/question 2/i).fill("Z.Z.");
    await page.getByRole("button", { name: /submit verification answers/i }).click();
    await expect(page.getByText("Attempts: 1 / 3")).toBeVisible();

    // Correct verification answers -> VERIFIED
    await page.getByLabel(/question 1/i).fill("Green metro card");
    await page.getByLabel(/question 2/i).fill("A.P.");
    await page.getByRole("button", { name: /submit verification answers/i }).click();
    await expect(page.getByText(/Ownership Verified!/i)).toBeVisible();

    // 5. Schedule safe handover, test wrong OTP failure, then confirm with real OTP -> RECOVERED
    await page.getByRole("button", { name: /schedule safe public handover/i }).click();
    await expect(page.getByText("482910")).toBeVisible();

    await page.getByLabel(/6-digit one-time code/i).fill("000000");
    await page.getByRole("button", { name: /confirm handover/i }).click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(
      /invalid one-time handover code/i
    );

    await page.getByLabel(/6-digit one-time code/i).fill("482910");
    await page.getByRole("button", { name: /confirm handover/i }).click();
    await expect(page.getByText(/successfully recovered/i)).toBeVisible();

    const axeClaim = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axeClaim.violations).toEqual([]);
  });
});
