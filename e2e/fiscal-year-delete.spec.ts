import { expect, test } from "@playwright/test";

test("deletes draft and closed fiscal years with their records, but never offers deletion for an active year", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring", 3);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const now = new Date().toISOString();
    const workspaceId = "e2e-fy-delete-group";
    const years = [
      { id: "e2e-fy-draft", name: "2024", startsOn: "2024-01-01", endsOn: "2024-12-31", status: "draft" },
      { id: "e2e-fy-closed", name: "2025", startsOn: "2025-01-01", endsOn: "2025-12-31", status: "closed" },
      { id: "e2e-fy-active", name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", status: "active" },
    ];
    const transaction = database.transaction(
      ["workspaces", "fiscalYears", "tierSettings", "memberFiscalYears", "contributions", "loans", "loanRepayments"],
      "readwrite",
    );
    transaction.objectStore("workspaces").put({
      id: workspaceId, name: "FY Delete Test Group", currency: "PHP", isArchived: false, createdAt: now, updatedAt: now,
    });
    for (const year of years) {
      transaction.objectStore("fiscalYears").put({
        ...year, workspaceId, createdAt: now, updatedAt: now,
      });
      transaction.objectStore("tierSettings").put({
        id: year.id + "-tier", workspaceId, fiscalYearId: year.id, tier: "bronze",
        settings: { displayName: "Bronze", enabled: true }, createdAt: now, updatedAt: now,
      });
    }
    transaction.objectStore("memberFiscalYears").put({
      id: "e2e-fy-draft-assignment", workspaceId, fiscalYearId: "e2e-fy-draft", memberId: "member-1",
      tier: "bronze", allocatedHeads: 1, createdAt: now, updatedAt: now,
    });
    transaction.objectStore("contributions").put({
      id: "e2e-fy-closed-contribution", workspaceId, fiscalYearId: "e2e-fy-closed", memberId: "member-1",
      weekStart: "2025-01-05", amountMinor: 5000, currency: "PHP", paidAt: "2025-01-05", createdAt: now, updatedAt: now,
    });
    transaction.objectStore("loans").put({
      id: "e2e-fy-closed-loan", workspaceId, fiscalYearId: "e2e-fy-closed", memberId: "member-1",
      principalMinor: 50000, interestMinor: 2500, totalDueMinor: 52500, currency: "PHP",
      termMonths: 1, status: "paid", createdAt: now, updatedAt: now,
    });
    transaction.objectStore("loanRepayments").put({
      id: "e2e-fy-closed-repayment", workspaceId, fiscalYearId: "e2e-fy-closed", loanId: "e2e-fy-closed-loan",
      memberId: "member-1", amountMinor: 52500, currency: "PHP", paidAt: "2025-02-05", createdAt: now, updatedAt: now,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
    localStorage.setItem("sfm-workspace-id", workspaceId);
  });

  await page.goto("/settings");
  const draftRow = page.getByRole("main").getByText("FY 2024", { exact: true }).locator("../../..");
  await expect(draftRow.getByRole("button", { name: "Delete" })).toBeVisible();
  await draftRow.getByRole("button", { name: "Delete" }).click();
  const draftConfirmation = page.getByRole("dialog", { name: "Delete FY 2024?" });
  await expect(draftConfirmation).toBeVisible();
  await expect(draftConfirmation).toContainText("draft fiscal year");
  await draftConfirmation.getByRole("button", { name: "Delete fiscal year" }).click();
  await expect(page.getByRole("main").getByText("FY 2024", { exact: true })).toHaveCount(0);

  const closedRow = page.getByRole("main").getByText("FY 2025", { exact: true }).locator("../../..");
  await expect(closedRow.getByRole("button", { name: "Delete" })).toBeVisible();
  await closedRow.getByRole("button", { name: "Delete" }).click();
  const closedConfirmation = page.getByRole("dialog", { name: "Delete FY 2025?" });
  await expect(closedConfirmation).toBeVisible();
  await expect(closedConfirmation).toContainText("closed fiscal year");
  await closedConfirmation.getByRole("button", { name: "Delete fiscal year" }).click();
  await expect(page.getByRole("main").getByText("FY 2025", { exact: true })).toHaveCount(0);

  const activeRow = page.getByRole("main").getByText("FY 2026", { exact: true }).locator("../../..");
  await expect(activeRow.getByRole("button", { name: "Close year" })).toBeVisible();
  await expect(activeRow.getByRole("button", { name: "Delete" })).toHaveCount(0);

  const remaining = await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring", 3);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(["fiscalYears", "contributions", "loans", "loanRepayments", "tierSettings", "memberFiscalYears"], "readonly");
    const stores = ["fiscalYears", "contributions", "loans", "loanRepayments", "tierSettings", "memberFiscalYears"];
    const counts = await Promise.all(stores.map(name => new Promise<number>((resolve, reject) => {
      const request = transaction.objectStore(name).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    })));
    database.close();
    return Object.fromEntries(stores.map((name, index) => [name, counts[index]]));
  });
  expect(remaining.fiscalYears).toBe(1);
  expect(remaining.contributions).toBe(0);
  expect(remaining.loans).toBe(0);
  expect(remaining.loanRepayments).toBe(0);
  expect(remaining.tierSettings).toBe(1);
  expect(remaining.memberFiscalYears).toBe(0);
});
