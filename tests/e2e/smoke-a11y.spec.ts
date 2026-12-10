import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Phase 1 UI & Accessibility Smoke", () => {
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
