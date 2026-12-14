import { expect, test } from "@playwright/test";

test("confirms fiscal-year create, activate, close, and delete actions with modal feedback and toasts", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const request = indexedDB.open("sinking-fund-monitoring", 2);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction("workspaces", "readwrite");
    transaction.objectStore("workspaces").put({
      id: "e2e-confirmation-group",
      name: "Confirmation Test Group",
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
    localStorage.setItem("sfm-workspace-id", "e2e-confirmation-group");
  });
  await page.reload();

  const year = new Date().getFullYear() + 1;
  const yearSelector = page.getByRole("button", { name: "Fiscal year", exact: true });
  await expect(yearSelector).toContainText("Select fiscal year");
  await yearSelector.click();
  await expect(page.getByText("No fiscal years yet")).toBeVisible();
  await expect(
    page.getByText("Create the first fiscal year to begin recording contributions and loans."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create fiscal year" }).click();
  await page.getByRole("button", { name: "Fiscal year to create" }).click();
  await page.getByRole("option", { name: String(year) }).click();
  await page.getByRole("button", { name: "Create " + year }).click();

  const createDialog = page.getByRole("dialog", {
    name: "Create fiscal year " + year + "?",
  });
  await expect(createDialog).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Create fiscal year" }),
  ).toHaveCount(0);
  await expect(
    createDialog.getByText(new RegExp("January 1 to December 31, " + year)),
  ).toBeVisible();

  await createDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("dialog", { name: "Create fiscal year" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create " + year }).click();
  const reopenedConfirmation = page.getByRole("dialog", {
    name: "Create fiscal year " + year + "?",
  });
  await expect(reopenedConfirmation).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Create fiscal year" }),
  ).toHaveCount(0);
  await reopenedConfirmation
    .getByRole("button", { name: "Create fiscal year" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Draft fiscal year created.",
  );
  await expect(yearSelector).toContainText(String(year));

  const yearRow = page
    .getByText(String(year), { exact: true })
    .locator("../..");
  await yearRow.getByRole("button", { name: "Activate" }).click();
  const activateDialog = page.getByRole("dialog", {
    name: "Activate FY " + year + "?",
  });
  await expect(activateDialog).toBeVisible();
  await activateDialog.getByRole("button", { name: "Activate year" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Fiscal year activated.",
  );

  await yearRow.getByRole("button", { name: "Close year" }).click();
  const closeDialog = page.getByRole("dialog", {
    name: "Close FY " + year + "?",
  });
  await expect(closeDialog).toBeVisible();
  await closeDialog.getByRole("button", { name: "Close fiscal year" }).click();
  await expect(page.getByRole("status")).toContainText("Fiscal year closed.");

  await yearRow.getByRole("button", { name: "Delete" }).click();
  const deleteDialog = page.getByRole("dialog", {
    name: "Delete closed FY " + year + "?",
  });
  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog.getByText(/cannot be undone/i)).toBeVisible();
  await deleteDialog
    .getByRole("button", { name: "Delete fiscal year" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Closed fiscal year deleted.",
  );
  await expect(page.getByText(String(year), { exact: true })).toHaveCount(0);
});
