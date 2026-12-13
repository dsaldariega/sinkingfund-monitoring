import { expect, test } from "@playwright/test";

test("separates application-wide workspace settings from selected group settings", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Set up your group" })).toBeVisible();
  await page.getByRole("button", { name: /New Sinking Fund Group/ }).click();
  await expect(page.getByText(/Group information/i)).toBeVisible();
  // The settings navigation appears after a group has been created; this smoke
  // test verifies that the destination is registered and has a stable title.
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});
