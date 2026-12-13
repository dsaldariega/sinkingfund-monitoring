import { expect, test } from "@playwright/test";

test("opens the full-width administrator dashboard without a login or legacy shell", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Sinking Fund Monitoring" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set up your group" })).toBeVisible();
  await expect(page.locator("#dlmsf-sidebar")).toHaveCount(0);
});
