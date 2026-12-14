import { expect, test } from "@playwright/test";

test("keeps the app usable when the optional Google Drive script is unavailable", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.abort(),
  );

  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();

  // Drive is an optional backup destination; an unavailable Google script
  // should not show an application error until the administrator uses it.
  await expect(page.locator('[data-toast="true"]')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
