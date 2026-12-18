import { expect, test, type Page } from "@playwright/test";

async function openDemoLoans(page: Page) {
  await page.goto("/demo-space");
  await page.getByRole("button", { name: /create & open sample group/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await page.goto("/loans");
  const history = page.getByRole("button", { name: "History", exact: true }).first();
  await expect(history).toBeVisible({ timeout: 15_000 });
  return history;
}

test("Escape dismisses only the nested control and restores its trigger", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "New Sinking Fund Group" }).click();
  const setup = page.getByRole("dialog", { name: "Create Sinking Fund Group" });
  await setup.getByRole("textbox", { name: "Group Name" }).fill("Keyboard test");
  await setup.getByRole("button", { name: "Continue" }).click();
  const frequency = setup.getByRole("button", { name: "Collection frequency" });
  await frequency.press("Enter");
  await expect(page.getByRole("option", { selected: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(frequency).toBeFocused();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  const calendar = setup.getByRole("button", { name: "Open calendar" });
  await calendar.press("Enter");
  const dates = page.getByRole("dialog", { name: "Choose a date" });
  await expect(dates.locator("button:focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dates).toHaveCount(0);
  await expect(calendar).toBeFocused();
  await expect(setup).toBeVisible();
});

test("history distinguishes repayments from empty loans and clears on navigation", async ({ page }) => {
  test.setTimeout(60_000);
  const history = await openDemoLoans(page);
  const [paid, empty] = await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["loans", "loanRepayments"]);
    const loans = tx.objectStore("loans").getAll();
    const payments = tx.objectStore("loanRepayments").getAll();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    const paidIds = new Set(payments.result.map((row) => row.loanId));
    const paidId = payments.result.find((row) => row.reference === "DEMO-REPAYMENT-01-A").loanId;
    return [paidId, loans.result.find((loan) => !paidIds.has(loan.id)).id]
      .map((id) => id.slice(0, 8));
  });
  const search = page.locator("main .sfm-table").getByRole("searchbox");
  const dialog = page.getByRole("dialog", { name: "Repayment History" });
  await search.fill(paid);
  await expect(page.locator("main .sfm-table")).toContainText(paid);
  await history.click();
  await expect(dialog).toContainText("DEMO-REPAYMENT-01-B");
  await expect(dialog).toContainText("₱316.25");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await search.fill(empty);
  await expect(page.locator("main .sfm-table")).toContainText(empty);
  await history.click();
  await expect(dialog).toContainText("No repayments yet");
  await expect(dialog).not.toContainText("DEMO-REPAYMENT");
  await page.evaluate(() => {
    window.history.pushState({}, "", "/demo-space");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(dialog).toHaveCount(0);
  await page.goBack();
  await expect(history).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test("a failed history read reports an error and can be retried", async ({ page }) => {
  test.setTimeout(60_000);
  const history = await openDemoLoans(page);
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      if (Array.isArray(stores) && stores.includes("loanRepayments")) {
        IDBDatabase.prototype.transaction = original;
        throw new Error("Test history unavailable");
      }
      return original.call(this, stores, mode, options);
    };
  });
  await history.click();
  await expect(page.locator('[data-toast][role="alert"]')).toContainText("Test history unavailable");
  await expect(page.getByText("No repayments yet")).toHaveCount(0);
  await history.click();
  const dialog = page.getByRole("dialog", { name: "Repayment History" });
  await expect(dialog).toContainText(/DEMO-REPAYMENT|No repayments yet/);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
