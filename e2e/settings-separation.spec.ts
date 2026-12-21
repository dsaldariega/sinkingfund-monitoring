import { expect, test } from "@playwright/test";

test("separates application-wide workspace settings from selected group settings", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();

  await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring");
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction("workspaces", "readwrite");
    transaction.objectStore("workspaces").put({
      id: "settings-scope-e2e",
      name: "Settings Scope Test Group",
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

  await page.evaluate(() => {
    localStorage.setItem("sfm-workspace-id", "settings-scope-e2e");
  });
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  const main = page.getByRole("main");
  await expect(main).toContainText("Manage fiscal years and backup copies for Settings Scope Test Group.");
  for (const name of ["Fiscal Year Management", "Group Backups & Reports", "Archive or Delete Group"]) {
    await expect(main.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await expect(main.getByRole("button", { name: "JSON Backup" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Permanently Delete Group" })).toBeVisible();
  // Theme belongs to the app header. Financial rules are shown on the audit tab.
  await expect(main.getByRole("button", { name: /Switch to .* mode/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.getByRole("button", { name: "Rules and Audit" }).click();
  await expect(page).toHaveURL(/\/audit$/);
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Contribution Policy/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Loan Rules/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sinking Fund Group" })).toContainText("Settings Scope Test Group");
});
