import { expect, test, type Page } from "@playwright/test";

async function startSetup(page: Page) {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "New Sinking Fund Group" }).click();
  const setup = page.getByRole("dialog", { name: "Create Sinking Fund Group" });
  await setup.getByRole("textbox", { name: "Group Name" }).fill("Test Circle");
  return setup;
}

test("review distinguishes saved preferences from applied rules and announces creation once", async ({ page }) => {
  const setup = await startSetup(page);
  const next = setup.getByRole("button", { name: "Continue" });
  const select = async (name: string, choice: string) => {
    await setup.getByRole("button", { name, exact: true }).click();
    await page.getByRole("option", { name: choice, exact: true }).click();
  };
  await next.click();
  await select("Collection frequency", "Monthly");
  await expect(setup).toContainText("weeks starting on Sunday");
  await next.click();
  await select("How Interest Is Calculated", "Interest decreases as the balance is paid");
  await select("Payment Frequency", "Every two weeks");
  await expect(setup).toContainText("Quotes use flat monthly interest");
  await next.click();
  await expect(setup).toContainText("overdue contributions manually");
  await next.click();
  await expect(setup).toContainText("Saved schedule · Monthly");
  await expect(setup).toContainText("each week, starting Sunday");
  await expect(setup).toContainText("Saved interest method · Declining balance");
  await expect(setup).toContainText("Saved repayment frequency · Every two weeks");
  await expect(setup).toContainText("flat monthly interest");
  await setup.getByRole("button", { name: "Create group" }).click();
  await page.getByRole("dialog", { name: "Create this Sinking Fund Group?" })
    .getByRole("button", { name: "Create group" }).click();

  const toast = page.locator("[data-toast]");
  await expect(toast).toHaveAttribute("role", "status");
  await expect(page.getByText("Your Sinking Fund Group has been created successfully.")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Dismiss notification" })).toHaveCount(1);
  const saved = await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("sinking-fund-monitoring");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction("workspaceSettings").objectStore("workspaceSettings").getAll();
      read.onsuccess = () => resolve(read.result[0].settings.groupConfiguration);
      read.onerror = () => reject(read.error);
      db.close();
    };
  }));
  expect(saved).toMatchObject({
    contributions: { frequency: "monthly" },
    loans: { calculationMethod: "declining_balance", repaymentFrequency: "biweekly" },
  });
  await expect(toast).toHaveCount(0, { timeout: 7000 });
});

test("a failed save shows one dismissible alert above the mobile wizard actions", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const setup = await startSetup(page);
  for (let i = 0; i < 4; i++) {
    await setup.getByRole("button", { name: "Continue" }).click();
  }
  const create = setup.getByRole("button", { name: "Create group" });
  await create.click();
  // Fail only the next write transaction in this isolated browser context.
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      if (mode === "readwrite") {
        IDBDatabase.prototype.transaction = original;
        throw new Error("Test storage unavailable");
      }
      return original.call(this, stores, mode, options);
    };
  });
  await page.getByRole("dialog", { name: "Create this Sinking Fund Group?" })
    .getByRole("button", { name: "Create group" }).click();
  const toast = page.locator("[data-toast]");
  await expect(toast).toHaveAttribute("role", "alert");
  await expect(toast).toContainText("Test storage unavailable");
  await create.click({ trial: true, timeout: 2500 });
  await toast.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(toast).toHaveCount(0);
  await expect(create).toBeEnabled();
});
