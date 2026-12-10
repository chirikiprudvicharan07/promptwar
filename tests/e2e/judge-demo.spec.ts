import { test, expect } from "@playwright/test";

test("judges can complete the simulated lost-and-found recovery walkthrough", async ({ page }) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/") && path !== "/api/health") {
      apiRequests.push(request.url());
    }
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Interactive Judge Walkthrough" })).toBeVisible();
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
