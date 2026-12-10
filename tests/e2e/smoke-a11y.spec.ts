import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Phase 1 UI & Accessibility Smoke", () => {
  test("shows demo personas without login prompts and keeps reports read-only", async ({
    page,
  }) => {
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
    await expect(page.getByText(/read-only demo: reports are not submitted/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Read-Only Demo" })).toBeDisabled();
    await expect(page.getByRole("button", { name: /sign in with google/i })).toHaveCount(0);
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

    for (const route of ["/report", "/inbox", "/review"]) {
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
