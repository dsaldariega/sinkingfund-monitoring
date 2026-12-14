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
  await expect(
    page.getByRole("heading", { name: "App Settings", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Group Settings" }),
  ).toBeVisible();
  await expect(
    page.getByText("Selected group only", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Currently editing", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Settings Scope Test Group", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Preference controls planned", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Financial rules", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Group data management", exact: true })).toBeVisible();
  await expect(page.getByText(/full editor for contribution frequency/i)).toBeVisible();
});
