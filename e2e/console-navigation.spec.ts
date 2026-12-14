import { expect, test } from "@playwright/test";

test("switches treasury sections without a full document reload", async ({
  page,
}) => {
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
    const transaction = database.transaction("workspaces", "readwrite");
    transaction.objectStore("workspaces").put({
      id: "e2e-navigation-group",
      name: "Navigation Test Group",
      currency: "PHP",
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  });
  await page.reload();

  let documentLoads = 0;
  page.on("load", () => {
    documentLoads += 1;
  });
  await page.getByRole("button", { name: "Loans & Repayments" }).click();
  await expect(page).toHaveURL(/\/loans$/);
  await expect(page.getByRole("heading", { name: "Loans & Repayments" })).toBeVisible();
  await expect(page.getByText("No loans recorded for this fiscal year")).toBeVisible();
  await page.getByRole("button", { name: "Members & Tiers" }).click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(
    page.getByRole("heading", { name: "Members & Tiers" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sinking Fund Distribution" }).click();
  await expect(page).toHaveURL(/\/distribution$/);
  await expect(page.getByText("Select a fiscal year to review its sinking fund distribution.")).toBeVisible();
  await page.getByRole("button", { name: "Contributions Ledger" }).click();
  await expect(page).toHaveURL(/\/payments$/);
  await expect(
    page.getByRole("heading", { name: "Contributions Ledger" }),
  ).toBeVisible();
  expect(documentLoads).toBe(0);
});
