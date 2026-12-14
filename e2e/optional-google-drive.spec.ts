import { expect, test } from "@playwright/test";

test("does not load the optional Google Drive SDK during normal app startup", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  const driveScriptRequests: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("request", (request) => {
    if (request.url().startsWith("https://accounts.google.com/gsi/client")) {
      driveScriptRequests.push(request.url());
    }
  });

  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();

  // Google services are needed only after the administrator chooses to connect.
  expect(driveScriptRequests).toEqual([]);
  await expect(page.locator('[data-toast="true"]')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
