import { expect, test } from "@playwright/test";

test("opens the full-width administrator dashboard without a login or legacy shell", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Sinking Fund Monitoring" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Create your first group" }),
  ).toBeVisible();
  await expect(page.locator("#dlmsf-sidebar")).toHaveCount(0);
});
