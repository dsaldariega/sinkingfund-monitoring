import { expect, test, type Page } from "@playwright/test";

async function holdLedgerReads(page: Page) {
  // Hold a write lock without modifying records in this isolated test context.
  await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring");
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("contributions", "readwrite");
        const store = tx.objectStore("contributions");
        const until = performance.now() + 15_000;
        let hold = true;
        window.addEventListener("release-ledger", () => { hold = false; }, { once: true });
        const read = () => {
          store.get("test-lock").onsuccess = () => {
            resolve();
            if (hold && performance.now() < until) read();
          };
        };
        read();
        db.close();
      };
    });
  });
}

test("hides the previous ledger while switching weeks and ignores late reads", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/demo-space");
  await page.getByRole("button", { name: /create & open sample group/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await page.goto("/payments");
  const bulk = page.getByRole("button", { name: "Add Remaining Weekly Contributions" });
  await expect(bulk).toBeEnabled({ timeout: 15_000 });
  const label = page.getByText(/^Week \d+ \(/).first();
  const original = await label.innerText();
  const calendar = page.getByRole("button", { name: "Open calendar" }).first();
  await calendar.click();

  await holdLedgerReads(page);
  await page.getByRole("dialog", { name: "Choose a date" }).locator('button[aria-pressed="false"]:enabled').filter({ hasText: /^\d+$/ }).first().click();
  await expect(page.getByText("Loading collection week…")).toBeVisible();
  await expect(bulk).toBeDisabled();
  await expect(page.getByText(original)).toHaveCount(0);
  await expect(page.locator("main .sfm-table article, main .sfm-table tbody td button")).toHaveCount(0);
  await expect(page.getByText(/^Balance Due:|^Net Overpaid:/)).toHaveCount(0);
  await calendar.click();
  await page.getByRole("button", { name: "This week" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("release-ledger")));
  await expect(bulk).toBeEnabled();
  await expect(label).toHaveText(original);
  await calendar.click();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(bulk).toBeDisabled();
  await expect(page.getByText("Select a collection week", { exact: true })).toBeVisible();
});

test("switching fiscal years hides prior payments until the selected year loads", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/demo-space");
  await page.getByRole("button", { name: /create & open sample group/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  // Copy only the demo year's setup into an empty, closed year.
  await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring");
    await new Promise<void>((resolve, reject) => {
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const stores = ["fiscalYears", "tierSettings", "memberFiscalYears"];
        const tx = db.transaction(stores, "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        for (const name of stores) {
          const store = tx.objectStore(name);
          const rows = store.getAll();
          rows.onsuccess = () => {
            for (const row of rows.result) {
              store.add(name === "fiscalYears"
                ? { ...row, id: "empty-year", name: "2001", status: "closed",
                    startsOn: "2001-01-01", endsOn: "2001-12-31" }
                : { ...row, id: "copy-" + row.id, fiscalYearId: "empty-year" });
            }
          };
        }
        db.close();
      };
    });
  });
  await page.goto("/payments");
  const bulk = page.getByRole("button", { name: "Add Remaining Weekly Contributions" });
  await expect(bulk).toBeEnabled({ timeout: 15_000 });
  const visit = (path: string) => page.evaluate((url) => {
    history.pushState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await visit("/settings");
  const view = page.getByRole("button", { name: "View Fiscal Year" });
  await expect(view).toBeVisible();
  await holdLedgerReads(page);
  await view.click();
  await visit("/dashboard");
  await expect(page.getByText("Loading selected records…")).toBeVisible();
  await visit("/payments");
  await expect(page.getByText("Loading collection week…")).toBeVisible();
  await expect(page.getByText(/^Paid: ₱/)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("release-ledger")));
  await expect(page.getByText("Paid: ₱0.00", { exact: true })).toBeVisible();
  await expect(bulk).toBeDisabled();
});
