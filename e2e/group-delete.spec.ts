import { expect, test } from "@playwright/test";

test("backs up a group and requires its exact name before permanently deleting it", async ({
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
      id: "e2e-delete-group",
      name: "E2E Test Group",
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

  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Delete group" })).toBeVisible();
  await page.getByRole("button", { name: "Delete group" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete “E2E Test Group”?" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText(/permanently deletes the group and all its records/i),
  ).toBeVisible();

  const downloadPromise = page.waitForEvent("download");
  await dialog
    .getByRole("button", { name: "Download backup" })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toContain("e2e-test-group-backup-");
  expect(download.suggestedFilename()).toMatch(/\.json$/);

  const confirmButton = dialog.getByRole("button", {
    name: "Permanently delete",
  });
  await expect(confirmButton).toBeDisabled();
  await dialog.getByPlaceholder("Enter the group name exactly").fill("E2E Test");
  await expect(confirmButton).toBeDisabled();
  await dialog
    .getByPlaceholder("Enter the group name exactly")
    .fill("E2E Test Group");
  await expect(confirmButton).toBeEnabled();
  await confirmButton.click();

  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();
  const remainingRecords = await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring", 3);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const stores = Array.from(database.objectStoreNames);
    const transaction = database.transaction(stores, "readonly");
    const counts = await Promise.all(
      stores.map(
        (name) =>
          new Promise<number>((resolve, reject) => {
            const getAll = transaction.objectStore(name).getAll();
            getAll.onsuccess = () =>
              resolve(
                getAll.result.filter(
                  (record: { id?: string; workspaceId?: string }) =>
                    record.id === "e2e-delete-group" ||
                    record.workspaceId === "e2e-delete-group",
                ).length,
              );
            getAll.onerror = () => reject(getAll.error);
          }),
      ),
    );
    database.close();
    return counts.reduce((total, count) => total + count, 0);
  });
  expect(remainingRecords).toBe(0);
});
