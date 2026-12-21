import { expect, test } from "@playwright/test";

test("opens the full-width administrator dashboard without a login or legacy shell", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.locator("header").first().getByRole("img", { name: "PondoTa" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New Sinking Fund Group" }),
  ).toBeVisible();
  await expect(page.locator("#dlmsf-sidebar")).toHaveCount(0);
});

test("the splash completes once per tab and the saved theme survives reload", async ({ page, context }) => {
  await page.goto("/dashboard");
  const splash = page.locator(".pondota-splash");
  await expect(splash).toBeVisible();
  await expect(splash).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  await expect(splash).toHaveCount(0);
  const other = await context.newPage();
  await other.emulateMedia({ reducedMotion: "reduce" });
  await other.goto("/dashboard");
  await expect(other.locator(".pondota-splash")).toBeVisible();
  await expect(other.locator(".pondota-splash")).toHaveCount(0, { timeout: 10_000 });
  await other.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(other.locator("html")).not.toHaveClass(/\bdark\b/);
});
