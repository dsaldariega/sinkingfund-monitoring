import { expect, test } from "@playwright/test";

const viewports = [
  { width: 360, height: 800 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
];

const routes = [
  "/dashboard",
  "/payments",
  "/loans",
  "/members",
  "/distribution",
  "/audit",
  "/settings",
];

for (const viewport of viewports) {
  test.describe(`responsive layout at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("keeps every main route within the viewport", async ({ page }) => {
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        await expect.poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);

        const legalNav = page.getByRole("navigation", { name: "Legal information" });
        await expect(legalNav).toBeVisible();
        for (const label of ["Privacy Policy", "Terms of Service"]) {
          const link = legalNav.getByRole("link", { name: label });
          await expect(link).toBeVisible();
          const bounds = await link.boundingBox();
          expect(bounds).not.toBeNull();
          expect(bounds!.x).toBeGreaterThanOrEqual(0);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
        }
      }
    });

    test("keeps the setup wizard usable without horizontal page overflow", async ({ page }) => {
      await page.goto("/dashboard");
      const openWizard = page.getByRole("button", { name: "Create your first group" });
      await expect(openWizard).toBeVisible();
      await openWizard.click();

      const dialog = page.getByRole("dialog", { name: "Create Sinking Fund Group" });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Sinking Fund Group Name").fill("Responsive Test Group");
      await expect.poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);

      const continueButton = dialog.getByRole("button", { name: "Continue" });
      const cancelButton = dialog.getByRole("button", { name: "Cancel" });
      await expect(continueButton).toBeVisible();
      await expect(cancelButton).toBeVisible();

      for (const control of [continueButton, cancelButton]) {
        const bounds = await control.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
      }

      await continueButton.click();
      await expect(dialog.getByRole("heading", { name: "Contribution rules" })).toBeVisible();
      await expect.poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await dialog.getByRole("button", { name: "Back" }).click();
      await expect(dialog.getByRole("heading", { name: "Group information" })).toBeVisible();
    });
  });
}
