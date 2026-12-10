import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Phase 1 UI & Accessibility Smoke", () => {
  test("shows fictional demo emails and does not duplicate the signed-out report notice", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText("owner@demo.example.com")).toBeVisible();
    await expect(page.getByText("finder@demo.example.com")).toBeVisible();
    await expect(page.getByText("reviewer@demo.example.com")).toBeVisible();
    await expect(page.getByText(/not login accounts or credentials/i)).toBeVisible();

    await page.goto("/report?type=LOST");
    await page.getByLabel("Short Title *").fill("Blue notebook");
    await page.getByLabel("Detailed Description *").fill("Blue notebook with a fabric cover.");
    await page.getByLabel(/place description/i).fill("Central Library");
    await page.getByLabel("Latitude *").fill("37.77");
    await page.getByLabel("Longitude *").fill("-122.41");
    await page.getByRole("button", { name: /confirm entered location/i }).click();
    await page.getByRole("button", { name: /submit report/i }).click();

    await expect(
      page.getByText("Please sign in with Google before submitting a report.")
    ).toHaveCount(0);
    await expect(page.getByText(/sign in with google to submit/i)).toBeVisible();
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

    for (const route of ["/report", "/inbox", "/review"]) {
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
      if (route === "/report") {
        await expect(page.getByLabel(/short title/i)).toBeVisible();
        await expect(page.getByLabel(/place description/i)).toBeVisible();
        await page.getByRole("button", { name: /open interactive map/i }).click();
      }
      const axeRoute = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(axeRoute.violations).toEqual([]);
    }

    expect(consoleErrors).toEqual([]);
  });
});
