import { openNavigationGroup } from "./navigation-fixture";
import { expect, test } from "@playwright/test";

const viewports = [
  // Web / desktop is the primary target; retain generous wide-screen coverage.
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1600, height: 1000 },
  // Tablet landscape and portrait.
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  // Common mobile portrait sizes.
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 430, height: 932 },
  // Mobile landscape: narrow and wider phones after rotation.
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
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

    test("uses the expected viewport orientation without forcing rotation", async ({ page }) => {
      const isLandscape = viewport.width > viewport.height;
      await page.goto("/dashboard");
      await expect.poll(() =>
        page.evaluate(() => window.matchMedia("(orientation: landscape)").matches),
      ).toBe(isLandscape);
      await expect.poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });

    test("keeps every main route within the viewport", async ({ page }) => {
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        await expect.poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth),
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

    test("keeps DataTable mobile cards and long content within the viewport", async ({ page }) => {
      test.skip(viewport.width >= 1024, "DataTable card layout is mobile-only");
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        await expect.poll(() => page.evaluate(() =>
          document.documentElement.scrollWidth <= window.innerWidth &&
          document.body.scrollWidth <= window.innerWidth,
        )).toBe(true);

        const cards = page.locator("main article, main [data-testid*='mobile-card'], main [data-testid*='record-card']");
        for (const card of await cards.all()) {
          if (!(await card.isVisible())) continue;
          const bounds = await card.boundingBox();
          expect(bounds).not.toBeNull();
          expect(bounds!.x).toBeGreaterThanOrEqual(-1);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
          const overflowing = await card.evaluate((element) => {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            let node: Node | null;
            while ((node = walker.nextNode())) {
              if (!(node.textContent ?? "").trim()) continue;
              const parent = node.parentElement;
              if (!parent) continue;
              const style = getComputedStyle(parent);
              if (parent.scrollWidth > parent.clientWidth + 1 &&
                  style.overflowX !== "auto" && style.overflowX !== "scroll" &&
                  style.overflowWrap !== "anywhere" && style.overflowWrap !== "break-word" &&
                  style.whiteSpace !== "normal") return true;
            }
            return false;
          });
          expect(overflowing, `Long text/amount clipped in ${route}`).toBe(false);
        }
      }
    });

    test("checks mobile member, modal, and payment touch targets", async ({ page }) => {
      test.skip(viewport.width >= 768);
      for (const route of ["/members", "/payments", "/loans", "/distribution"]) {
        await page.goto(route);
        await expect(page.locator("main")).toBeVisible();
        const selectors = [
          'main button[aria-label*="head" i]',
          'main article button',
          'main button:has-text("Record Payment")',
          'main button:has-text("Deactivate")',
          'main button:has-text("Reactivate")',
          'main button:has-text("Delete")',
          'main button:has-text("Confirm Payment")',
          'main button:has-text("Cancel")',
          'main [role="dialog"] button',
        ];
        for (const button of await page.locator(selectors.join(",")).all()) {
          if (!(await button.isVisible())) continue;
          const bounds = await button.boundingBox();
          expect(bounds).not.toBeNull();
          expect(bounds!.width, `Touch target too narrow on ${route}`).toBeGreaterThanOrEqual(44);
          expect(bounds!.height, `Touch target too short on ${route}`).toBeGreaterThanOrEqual(44);
          expect(bounds!.x).toBeGreaterThanOrEqual(-1);
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
        }
      }
    });
    test("centers the first-group empty state within the available main area", async ({ page }) => {
      await page.goto("/dashboard");
      const heading = page.getByRole("heading", { name: "Create your first Sinking Fund Group" });
      await expect(heading).toBeVisible();
      const card = heading.locator("xpath=ancestor::section[1]");
      const main = page.locator("main");
      const [cardBounds, mainBounds] = await Promise.all([card.boundingBox(), main.boundingBox()]);
      expect(cardBounds).not.toBeNull();
      expect(mainBounds).not.toBeNull();
      expect(Math.abs((cardBounds!.x + cardBounds!.width / 2) - (mainBounds!.x + mainBounds!.width / 2))).toBeLessThanOrEqual(1);
      expect(Math.abs((cardBounds!.y + cardBounds!.height / 2) - (mainBounds!.y + mainBounds!.height / 2))).toBeLessThanOrEqual(2);
    });

    test("centers the shared content column on wide viewports", async ({ page }) => {
      await page.goto("/dashboard");
      const main = page.locator("main");
      await expect(main).toBeVisible();
      const bounds = await main.boundingBox();
      const availableCenter = await page.evaluate(() => {
        const bounds = document.body.getBoundingClientRect();
        return bounds.left + bounds.width / 2;
      });
      expect(bounds).not.toBeNull();
      expect(Math.abs((bounds!.x + bounds!.width / 2) - availableCenter)).toBeLessThanOrEqual(1);
      expect(bounds!.width).toBeLessThanOrEqual(1440);

      const headerContent = page.locator("header > div").first();
      const footerContent = page.locator('footer nav[aria-label="Legal information"]').locator("..");
      const headerBounds = await headerContent.boundingBox();
      const footerBounds = await footerContent.boundingBox();
      expect(headerBounds).not.toBeNull();
      expect(footerBounds).not.toBeNull();
      expect(Math.abs((headerBounds!.x + headerBounds!.width / 2) - availableCenter)).toBeLessThanOrEqual(1);
      expect(Math.abs((footerBounds!.x + footerBounds!.width / 2) - availableCenter)).toBeLessThanOrEqual(1);
    });

    test("keeps the setup wizard usable without horizontal page overflow", async ({ page }) => {
      await page.goto("/dashboard");
      const openWizard = page.getByRole("button", { name: "New Sinking Fund Group" });
      await expect(openWizard).toBeVisible();
      await openWizard.click();

      const dialog = page.getByRole("dialog", { name: "Create Sinking Fund Group" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("textbox", { name: "Group Name" }).fill("Responsive Test Group");
      await expect.poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth),
      ).toBe(true);

      const continueButton = dialog.getByRole("button", { name: "Continue" });
      const cancelButton = dialog.getByRole("button", { name: "Cancel" });
      // Measure final interactive dimensions, not the modal's entrance scale animation.
      await dialog.evaluate(async (element) => {
        await Promise.all(
          element.getAnimations({ subtree: true }).map((animation) => animation.finished),
        );
      });

      const assertWizardActionsReachable = async () => {
        const actions = dialog.locator("form > div").last();
        await expect(actions).toBeVisible();
        for (const button of await actions.getByRole("button").all()) {
          await expect(button).toBeVisible();
          await expect(button).toBeEnabled();
          const bounds = await button.boundingBox();
          expect(bounds).not.toBeNull();
          expect(bounds!.width).toBeGreaterThanOrEqual(44);
          expect(bounds!.height).toBeGreaterThanOrEqual(44);
          expect(bounds!.x).toBeGreaterThanOrEqual(-1);
          const currentViewport = page.viewportSize();
          expect(bounds!.x + bounds!.width).toBeLessThanOrEqual((currentViewport?.width ?? viewport.width) + 1);
          expect(bounds!.y).toBeGreaterThanOrEqual(-1);
          expect(bounds!.y + bounds!.height).toBeLessThanOrEqual((currentViewport?.height ?? viewport.height) + 1);
          await button.click({ trial: true });
        }
      };
      await expect(continueButton).toBeVisible();
      await expect(cancelButton).toBeVisible();
      await assertWizardActionsReachable();

      // Simulate the reduced visual viewport commonly produced by an on-screen keyboard.
      await page.setViewportSize({ width: viewport.width, height: 480 });
      await assertWizardActionsReachable();
      await page.setViewportSize(viewport);

      for (const control of [continueButton, cancelButton]) {
        const bounds = await control.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
      }

      await continueButton.click();
      await expect(dialog.getByRole("heading", { name: "Contribution Rules" })).toBeVisible();
      await assertWizardActionsReachable();
      await expect.poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await dialog.getByRole("button", { name: "Continue" }).click();
      await expect(dialog.getByRole("heading", { name: "Loan Rules" })).toBeVisible();
      await assertWizardActionsReachable();
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeVisible();

      await dialog.getByRole("button", { name: "Continue" }).click();
      await expect(dialog.getByRole("heading", { name: "Member Tiers" })).toBeVisible();
      await assertWizardActionsReachable();
      await expect(dialog.getByRole("button", { name: "Continue" })).toBeVisible();

      await dialog.getByRole("button", { name: "Continue" }).click();
      await expect(dialog.getByRole("heading", { name: "Review & Create" })).toBeVisible();
      await assertWizardActionsReachable();
      await expect(dialog.getByRole("button", { name: "Create group" })).toBeVisible();

      const wizardForm = dialog.locator("form");
      const wizardContent = wizardForm.locator(":scope > div").first();
      const wizardFooter = wizardForm.locator(":scope > div").last();
      await expect(wizardFooter).toBeVisible();
      const [contentBounds, footerBounds] = await Promise.all([
        wizardContent.boundingBox(),
        wizardFooter.boundingBox(),
      ]);
      expect(contentBounds).not.toBeNull();
      expect(footerBounds).not.toBeNull();
      expect(footerBounds!.y + footerBounds!.height).toBeLessThanOrEqual(viewport.height);
      expect(footerBounds!.y).toBeGreaterThanOrEqual(contentBounds!.y);

      await dialog.getByRole("button", { name: "Back" }).click();
      await expect(dialog.getByRole("heading", { name: "Member Tiers" })).toBeVisible();
      await dialog.getByRole("button", { name: "Back" }).click();
      await expect(dialog.getByRole("heading", { name: "Loan Rules" })).toBeVisible();
      await dialog.getByRole("button", { name: "Back" }).click();
      await expect(dialog.getByRole("heading", { name: "Contribution Rules" })).toBeVisible();
      await dialog.getByRole("button", { name: "Back" }).click();
      await expect(dialog.getByRole("heading", { name: "Group Details" })).toBeVisible();
    });
  });
}


for (const viewport of viewports.filter((item) => item.width < 768)) {
  test.describe(`mobile navigation at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("keeps section navigation anchored and reachable", async ({ page }) => {
      await openNavigationGroup(page);
      const nav = page.getByRole("navigation", { name: "Main navigation" });
      await expect(nav).toBeVisible();
      await expect(nav).toHaveCount(1);
      const more = nav.locator("summary");
      const menu = nav.locator("details");
      await expect(nav.getByRole("button", { name: "Overview" })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const bounds = await nav.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height + 1);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      const header = page.locator("header").first();
      await expect(header).toHaveCSS("position", "sticky");
      expect((await header.boundingBox())!.height).toBeGreaterThanOrEqual(56);
      for (const control of await nav.locator(":scope > button, summary").all()) {
        const box = await control.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      }

      // The same header serves all widths. Excess tabs move into More.
      if (await more.isVisible()) {
        await more.click();
        await expect(menu).toHaveAttribute("open", "");
        await page.mouse.click(8, bounds!.y + bounds!.height + 16);
        await expect(menu).not.toHaveAttribute("open", "");
        await more.click();
      }
      for (const label of ["Overview", "Contributions", "Loans", "Members", "Distribution", "Rules and Audit"]) {
        await expect(nav.getByRole("button", { name: label, exact: true })).toBeVisible();
      }
      await nav.getByRole("button", { name: "Distribution", exact: true }).click();
      await expect(page).toHaveURL(/\/distribution$/);
      await expect(nav.locator("details[open]")).toHaveCount(0);
    });
  });
}
