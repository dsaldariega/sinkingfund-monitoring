import { expect, test, type Page } from "@playwright/test";

async function openSettings(page: Page, draft = false) {
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Create your first Sinking Fund Group" }),
  ).toBeVisible();
  await page.evaluate(async (includeDraft) => {
    const request = indexedDB.open("sinking-fund-monitoring", 3);
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(["workspaces", "fiscalYears", "tierSettings"], "readwrite");
    transaction.objectStore("workspaces").put({
      id: "e2e-confirmation-group",
      name: "Confirmation Test Group",
      currency: "PHP",
      isArchived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    if (includeDraft) {
      const now = new Date().toISOString();
      transaction.objectStore("tierSettings").add({
        id: "draft-bronze", workspaceId: "e2e-confirmation-group",
        fiscalYearId: "legacy-draft", tier: "bronze", settings: { enabled: true },
        createdAt: now, updatedAt: now,
      });
      transaction.objectStore("fiscalYears").add({
        id: "legacy-draft", workspaceId: "e2e-confirmation-group", name: "2024",
        startsOn: "2024-01-07", endsOn: "2025-01-06", status: "draft",
        createdAt: now, updatedAt: now,
      });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
    localStorage.setItem("sfm-workspace-id", "e2e-confirmation-group");
  }, draft);
  await page.goto("/settings");
}

test("starts an existing draft only after confirmation", async ({ page }) => {
  await openSettings(page, true);
  await page.getByRole("button", { name: "Start Year" }).click();
  const confirm = page.getByRole("dialog", { name: "Start Year FY 2024?" });
  await confirm.getByRole("button", { name: "Start Fiscal Year" }).click();
  await expect(page.locator("[data-toast]")).toContainText("Fiscal year started.");
  await expect(page.getByRole("button", { name: "Close Year" })).toBeVisible();
  await expect(page.locator("header").first()).toContainText("FY 2024");
});

test("confirms fiscal-year create, automatic activation, close, and delete actions with modal feedback and toasts", async ({
  page,
}) => {
  await openSettings(page);
  const fiscalYearName = "FY " + await page.evaluate(() => new Date().getFullYear());
  const header = page.locator("header").first();
  await expect(header).toContainText("No fiscal year selected");
  await expect(page.getByText("No Fiscal Years Yet")).toBeVisible();
  const create = page.getByRole("button", { name: "Create Fiscal Year", exact: true });
  await create.click();
  const createDialog = page.getByRole("dialog", {
    name: "Create fiscal year",
  });
  await expect(createDialog).toBeVisible();
  await expect(createDialog.getByText(/Sinking Fund Distribution Date/)).toBeVisible();
  await expect(createDialog.getByText(/Choose a Sunday start date/)).toBeVisible();
  await createDialog.getByRole("button", { name: "Open calendar" }).first().click();
  await page.getByRole("button", { name: "This week" }).click();
  await createDialog.getByRole("button", { name: "Create fiscal year" }).click();
  const reopenedConfirmation = page.getByRole("dialog", {
    name: "Create fiscal year " + fiscalYearName + "?",
  });
  await expect(reopenedConfirmation).toBeVisible();
  await reopenedConfirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(createDialog).toBeVisible();
  await createDialog.getByRole("button", { name: "Create fiscal year" }).click();
  await reopenedConfirmation
    .getByRole("button", { name: "Create fiscal year" })
    .click();
  await expect(page.locator('[data-toast="true"]')).toContainText(
    "Fiscal year created and activated.",
  );
  await expect(header).toContainText(fiscalYearName);
  await expect(create).toBeDisabled();
  const yearRow = page.getByRole("main").getByText(fiscalYearName, { exact: true }).locator("../../..");
  await expect(yearRow).toContainText(/active/i);
  await expect(yearRow.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await yearRow.getByRole("button", { name: "Close year" }).click();
  const closeDialog = page.getByRole("dialog", {
    name: "Close " + fiscalYearName + "?",
  });
  await expect(closeDialog).toBeVisible();
  await closeDialog.getByRole("button", { name: "Close fiscal year" }).click();
  await expect(page.locator('[data-toast="true"]')).toContainText("Fiscal year closed.");

  await expect(create).toBeEnabled();
  await yearRow.getByRole("button", { name: "Delete" }).click();
  const deleteDialog = page.getByRole("dialog", {
    name: "Delete " + fiscalYearName + "?",
  });
  await expect(deleteDialog).toBeVisible();
  await expect(deleteDialog.getByText(/cannot be undone/i)).toBeVisible();
  await deleteDialog
    .getByRole("button", { name: "Delete fiscal year" })
    .click();
  await expect(page.locator('[data-toast="true"]')).toContainText(
    "Closed fiscal year deleted.",
  );
  await expect(page.getByText(fiscalYearName, { exact: true })).toHaveCount(0);
});
