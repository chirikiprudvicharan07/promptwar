import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Phase 1 UI & Accessibility Smoke", () => {
  test("shows demo personas and requires a real account to submit reports", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("banner").getByText("owner@demo.example.com")).toBeVisible();
    await expect(page.getByRole("main").getByText("owner@demo.example.com")).toBeVisible();
    await expect(page.getByRole("main").getByText("finder@demo.example.com")).toBeVisible();
    await expect(page.getByRole("main").getByText("reviewer@demo.example.com")).toBeVisible();
    await expect(
      page.getByRole("main").getByText(/not login accounts or credentials/i)
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in with google/i })).toHaveCount(0);
    await page.getByLabel("Demo user").selectOption("FINDER");
    await expect(page.getByRole("banner").getByText("finder@demo.example.com")).toBeVisible();

    await page.goto("/report?type=LOST");
    await expect(
      page.getByText(/configure the supabase server credentials, apply the database migration/i)
    ).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(1);
    await expect(page.getByRole("link", { name: /open the sample walkthrough/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Backend Setup Required" })).toBeDisabled();
    await expect(page.getByRole("button", { name: /sign in with google/i })).toHaveCount(0);

    await page.goto("/auth?next=%2Freport");
    await expect(page.getByRole("heading", { name: "Account access" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
  });

  test("email confirmation from local or production uses the canonical production callback", async ({
    page,
  }) => {
    let confirmationRedirect = "";
    await page.route("**/*", async (route) => {
      if (!new URL(route.request().url()).pathname.endsWith("/auth/v1/signup")) {
        await route.continue();
        return;
      }
      confirmationRedirect = new URL(route.request().url()).searchParams.get("redirect_to") ?? "";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "confirmation-test-user",
          aud: "authenticated",
          role: "authenticated",
          email: "confirmation@example.test",
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: {},
          identities: [],
          created_at: "2026-12-10T00:00:00.000Z",
        }),
      });
    });

    await page.goto("/auth");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("Email").fill("confirmation@example.test");
    await page.getByLabel("Password").fill("valid-password-123");
    const createAccountButton = page.getByRole("button", { name: "Create account" }).last();
    await expect(createAccountButton).toBeEnabled();
    await createAccountButton.click();

    await expect(page.getByRole("status")).toContainText(/check your email to confirm/i);
    expect(confirmationRedirect).toBe("https://lost-and-found-detective-roan.vercel.app/auth");
    expect(confirmationRedirect).not.toContain("localhost");
  });

  test("completes the clearly labeled simulated recovery walkthrough", async ({ page }) => {
    const apiRequests: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/") && path !== "/api/health") {
        apiRequests.push(request.url());
      }
    });

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Interactive Judge Walkthrough" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Interactive demo ready · live reports unavailable" })
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: /how the lost & found detective works/i })
    ).toBeVisible();
    await expect(
      page.getByText(/does not call AI, access the database, create reports/i)
    ).toBeVisible();
    await page.getByRole("button", { name: /run sample match/i }).click();

    await page.getByLabel("What was inside the wallet?").fill("I don't know");
    await page.getByRole("button", { name: /check sample answer/i }).click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(
      /sample answer does not match/i
    );

    await page.getByLabel("What was inside the wallet?").fill("Green metro card");
    await page.getByRole("button", { name: /check sample answer/i }).click();
    await expect(page.getByRole("heading", { name: "Fraud review" })).toBeVisible();
    await expect(page.getByText(/sample ownership verified/i)).toBeVisible();

    await page.getByRole("button", { name: /continue to sample handover/i }).click();
    await page.getByLabel("Sample one-time code").fill("000000");
    await page.getByRole("button", { name: /confirm sample handover/i }).click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(
      /sample code is incorrect/i
    );

    await page.getByLabel("Sample one-time code").fill("482910");
    await page.getByRole("button", { name: /confirm sample handover/i }).click();
    await expect(page.getByRole("heading", { name: "Sample recovery complete" })).toBeVisible();
    await page.getByRole("button", { name: /replay walkthrough/i }).click();
    await expect(page.getByRole("button", { name: /run sample match/i })).toBeVisible();
    expect(apiRequests).toEqual([]);
  });

  test("GPS selection uses a fresh high-accuracy fix and shows its reported accuracy", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({
      latitude: 37.7749,
      longitude: -122.4194,
      accuracy: 14,
    });

    await page.goto("/report");
    await expect(page.getByLabel("Latitude *")).toHaveValue("");
    await expect(page.getByLabel("Longitude *")).toHaveValue("");
    await expect(page.getByLabel(/place description/i)).toHaveValue("");
    await page.getByRole("button", { name: /use my gps/i }).click();

    await expect(page.getByLabel("Latitude *")).toHaveValue("37.7749");
    await expect(page.getByLabel("Longitude *")).toHaveValue("-122.4194");
    await expect(page.getByText(/device-reported accuracy: approximately 14 m/i)).toBeVisible();
    await expect(page.getByText(/estimated radius, not a guarantee/i)).toBeVisible();

    await page.getByRole("button", { name: /open interactive map/i }).click();
    const map = page.getByRole("region", { name: /interactive openstreetmap location picker/i });
    await expect(map).toBeVisible();
    await expect(page.getByText(/map loaded\. click to place a pin/i)).toBeVisible();
    await map.click({ position: { x: 120, y: 120 } });
    await expect(page.getByText(/pinned coordinates/i)).toBeVisible();
  });

  test("home and shell pages render with security headers and pass WCAG 2.2 AA axe checks", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-frame-options"]).toBe("DENY");
    expect(response?.headers()["x-content-type-options"]).toBe("nosniff");

    await expect(page.getByRole("heading", { name: /reunite lost belongings/i })).toBeVisible();

    const axeHome = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(axeHome.violations).toEqual([]);

    for (const route of ["/report", "/auth", "/inbox", "/review"]) {
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
      if (route === "/report") {
        await expect(page.getByLabel(/short title/i)).toBeVisible();
        await expect(page.getByLabel(/place description/i)).toBeVisible();
        await page.getByRole("button", { name: /open interactive map/i }).click();
        await expect(
          page.getByRole("region", { name: /interactive openstreetmap location picker/i })
        ).toBeVisible();
        await expect(page.getByText(/openstreetmap contributors/i).last()).toBeVisible();
      }
      const axeRoute = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(axeRoute.violations).toEqual([]);
    }

    expect(consoleErrors).toEqual([]);
  });
});
