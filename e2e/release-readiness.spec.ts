import { expect, test, type Page } from "@playwright/test";
import type {
  ContributionRecord, FiscalYearRecord, MemberFiscalYearRecord, StoreName,
} from "../lib/db/indexed-db";
import type { WorkspaceBackup } from "../lib/db/workspace-backup";

test.use({ viewport: { width: 1440, height: 1000 } });
test.setTimeout(90_000);

const STORE_NAMES: StoreName[] = [
  "workspaces", "fiscalYears", "members", "tierSettings", "memberFiscalYears",
  "contributions", "loans", "loanRepayments", "auditLogs", "workspaceSettings", "distributions",
];
const RESTORE_NEW_TITLE = "Restore this Sinking Fund Group?";
const RESTORE_EXISTING_TITLE = "Replace this group's data?";
type StoredRow = { id: string; workspaceId?: string; [key: string]: unknown };
type DatabaseSnapshot = Record<StoreName, StoredRow[]>;
type DownloadedBackup = { name: string; mimeType: string; buffer: Buffer; snapshot: WorkspaceBackup };

/** Read-only evidence from every store; all test records are created through the UI. */
async function readSnapshot(page: Page, workspaceId?: string): Promise<DatabaseSnapshot> {
  return page.evaluate(async ({ stores, scope }) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sinking-fund-monitoring");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const transaction = database.transaction(stores, "readonly");
      const complete = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      const records = await Promise.all(stores.map(name => new Promise<StoredRow[]>((resolve, reject) => {
        const request = transaction.objectStore(name).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })));
      await complete;
      return Object.fromEntries(stores.map((name, index) => [name, records[index]
        .filter(row => !scope || (name === "workspaces" ? row.id === scope : row.workspaceId === scope))
        .sort((left, right) => left.id.localeCompare(right.id)),
      ])) as DatabaseSnapshot;
    } finally {
      database.close();
    }
  }, { stores: STORE_NAMES, scope: workspaceId });
}

async function createGroup(page: Page, name: string, allowHeadChanges = false): Promise<string> {
  await page.goto("/dashboard");
  const firstGroupHeading = page.getByRole("heading", { name: "Create your first Sinking Fund Group", exact: true });
  const selector = page.getByRole("button", { name: "Sinking Fund Group", exact: true });
  await expect(firstGroupHeading.or(selector)).toBeVisible();
  if (await firstGroupHeading.isVisible()) {
    await page.getByRole("button", { name: "New Sinking Fund Group", exact: true }).click();
  } else {
    await selector.click();
    await page.getByRole("listbox", { name: "Sinking Fund Group", exact: true })
      .getByRole("button", { name: "New Group", exact: true }).click();
  }
  const wizard = page.getByRole("dialog", { name: "Create Sinking Fund Group", exact: true });
  await wizard.getByRole("textbox", { name: "Group Name", exact: true }).fill(name);
  const headPolicy = wizard.getByRole("checkbox", { name: /^Allow share changes during an active fiscal year/ });
  await expect(headPolicy).not.toBeChecked();
  if (allowHeadChanges) await headPolicy.check();
  for (let step = 0; step < 4; step += 1) {
    await wizard.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await expect(wizard).toContainText("Active-year share changes");
  await wizard.getByRole("button", { name: "Create group", exact: true }).click();
  await page.getByRole("dialog", { name: "Create this Sinking Fund Group?", exact: true })
    .getByRole("button", { name: "Create group", exact: true }).click();
  await expect(wizard).toBeHidden();
  await expect(selector).toContainText(name);
  const workspace = (await readSnapshot(page)).workspaces.find(row => row.name === name);
  expect(workspace).toBeDefined();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sfm-workspace-id"))).toBe(workspace!.id);
  return workspace!.id;
}

async function createActiveYear(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Create Fiscal Year", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /^Create fiscal year$/i });
  await dialog.getByRole("button", { name: "Open calendar", exact: true }).first().click();
  await page.getByRole("dialog", { name: "Choose a date", exact: true })
    .getByRole("button", { name: "This week", exact: true }).click();
  await dialog.getByRole("button", { name: /^Create fiscal year$/i }).click();
  await page.getByRole("dialog", { name: /^Create fiscal year FY \d+\?$/i })
    .getByRole("button", { name: /^Create fiscal year$/i }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-toast="true"]')).toContainText("Fiscal year created and activated.");
}

async function registerMember(page: Page, name: string, heads = 1) {
  await page.goto("/members");
  await page.getByRole("button", { name: /^Add member$/i }).click();
  const dialog = page.getByRole("dialog", { name: "Add a Member", exact: true });
  await dialog.getByLabel("Full name", { exact: true }).fill(name);
  await dialog.getByLabel("Initial heads", { exact: true }).fill(String(heads));
  await dialog.getByRole("button", { name: "Add member", exact: true }).click();
  await page.getByRole("dialog", { name: "Register this member?", exact: true })
    .getByRole("button", { name: "Add a Member", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Increase " + name + " heads", exact: true })).toBeVisible();
}

async function recordOnlyMemberPayment(page: Page, pesos: number) {
  await page.goto("/payments");
  await page.getByRole("button", { name: "Record Payment", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Record a Contribution", exact: true });
  await dialog.getByLabel("Payment amount (₱ PHP)", { exact: true }).fill(String(pesos));
  await dialog.getByRole("button", { name: "Save payment", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /^PAID\s+1$/ })).toBeVisible();
}

async function downloadBackup(page: Page): Promise<DownloadedBackup> {
  await page.goto("/settings");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "JSON Backup", exact: true }).click();
  const download = await downloadEvent;
  const stream = await download.createReadStream();
  if (!stream) throw new Error("The JSON backup download did not produce a readable file.");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const buffer = Buffer.concat(chunks);
  const snapshot = JSON.parse(buffer.toString("utf8")) as WorkspaceBackup;
  expect(snapshot.format).toBe("sinking-fund-monitoring-workspace");
  expect(snapshot.version).toBe(1);
  return { name: download.suggestedFilename(), mimeType: "application/json", buffer, snapshot };
}

async function chooseLocalBackup(page: Page, file: Pick<DownloadedBackup, "name" | "mimeType" | "buffer">) {
  const fileChooserEvent = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restore JSON Backup", exact: true }).click();
  const chooser = await fileChooserEvent;
  await chooser.setFiles({ name: file.name, mimeType: file.mimeType, buffer: file.buffer });
}

function sortedRows(rows: unknown[]) {
  return [...rows].sort((left, right) => (left as StoredRow).id.localeCompare((right as StoredRow).id));
}

async function expectRestoredRecords(page: Page, backup: WorkspaceBackup) {
  const actual = await readSnapshot(page, backup.workspace.id);
  expect(actual.workspaces).toEqual([backup.workspace]);
  for (const [store, rows] of Object.entries(backup.records)) {
    if (store !== "auditLogs") expect(actual[store as StoreName], store).toEqual(sortedRows(rows!));
  }
  const previousAudits = backup.records.auditLogs ?? [];
  expect(actual.auditLogs).toHaveLength(previousAudits.length + 1);
  for (const audit of previousAudits) expect(actual.auditLogs).toContainEqual(audit);
  expect(actual.auditLogs.filter(row => row.action === "workspace.restored")).toHaveLength(1);
  return actual;
}

test("downloaded JSON restores into an empty browser, keeps head history, and replaces only its own group", async ({ page, browser }) => {
  const groupName = "Recovery Timeline Group";
  const memberName = "Recovery Member";
  const workspaceId = await createGroup(page, groupName, true);
  await createActiveYear(page);
  await registerMember(page, memberName);
  await recordOnlyMemberPayment(page, 50);
  const before = await readSnapshot(page, workspaceId);
  await page.goto("/members");
  const increase = page.getByRole("button", { name: "Increase " + memberName + " heads", exact: true });
  await expect(increase).toBeEnabled();
  await increase.click();
  await expect(page.locator('[data-toast="true"]')).toContainText("shares are scheduled to change to 2");
  const memberRow = page.getByRole("row").filter({ hasText: memberName });
  await expect(memberRow).toContainText("Scheduled from");
  await expect(memberRow).toContainText("Current: 1");

  await page.goto("/payments");
  const previousWeekRow = page.getByRole("row").filter({ hasText: memberName });
  await expect(previousWeekRow.getByRole("cell").nth(2)).toHaveText("1");
  await expect(previousWeekRow.getByRole("cell").nth(3)).toHaveText("₱50.00");
  await expect(previousWeekRow.getByRole("cell").nth(4)).toHaveText("₱50.00");
  await expect(previousWeekRow.getByRole("cell").nth(5)).toHaveText("₱0.00");
  expect((await readSnapshot(page, workspaceId)).contributions).toEqual(before.contributions);
  const downloaded = await downloadBackup(page);
  const assignment = downloaded.snapshot.records.memberFiscalYears![0] as MemberFiscalYearRecord;
  expect(assignment.allocatedHeads).toBe(2);
  expect(assignment.headHistory).toHaveLength(2);
  expect(assignment.headHistory!.map(entry => entry.allocatedHeads)).toEqual([1, 2]);

  const cleanContext = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    viewport: { width: 1440, height: 1000 },
  });
  try {
    const recoveredPage = await cleanContext.newPage();
    await recoveredPage.goto("/dashboard");
    await expect(recoveredPage.getByRole("heading", { name: "Create your first Sinking Fund Group", exact: true })).toBeVisible();
    expect((await readSnapshot(recoveredPage)).workspaces).toHaveLength(0);
    await chooseLocalBackup(recoveredPage, downloaded);
    const restore = recoveredPage.getByRole("dialog", { name: RESTORE_NEW_TITLE, exact: true });
    await expect(restore).toContainText(groupName);
    expect((await readSnapshot(recoveredPage)).workspaces).toHaveLength(0);
    await restore.getByRole("button", { name: "Restore group", exact: true }).click();
    await expect(recoveredPage.getByRole("button", { name: "Sinking Fund Group", exact: true })).toContainText(groupName);
    await expectRestoredRecords(recoveredPage, downloaded.snapshot);
    await recoveredPage.goto("/members");
    const recoveredMemberRow = recoveredPage.getByRole("row").filter({ hasText: memberName });
    await expect(recoveredMemberRow).toContainText("Scheduled from");
    await expect(recoveredMemberRow).toContainText("Current: 1");

    // The replacement must discard this newer member, rather than merge records.
    await registerMember(recoveredPage, "Added after backup");
    expect((await readSnapshot(recoveredPage, workspaceId)).members).toHaveLength(2);
    const otherWorkspaceId = await createGroup(recoveredPage, "Keep This Other Group");
    await createActiveYear(recoveredPage);
    await registerMember(recoveredPage, "Other Group Member");
    await recordOnlyMemberPayment(recoveredPage, 50);
    const otherBefore = await readSnapshot(recoveredPage, otherWorkspaceId);
    await recoveredPage.goto("/settings");
    await chooseLocalBackup(recoveredPage, downloaded);
    const replace = recoveredPage.getByRole("dialog", { name: RESTORE_EXISTING_TITLE, exact: true });
    await expect(replace).toContainText(groupName);
    await expect(replace).toContainText(/Other groups will not be changed/);
    await replace.getByRole("button", { name: "Replace group data", exact: true }).click();
    await expect(recoveredPage.getByRole("button", { name: "Sinking Fund Group", exact: true })).toContainText(groupName);
    await expectRestoredRecords(recoveredPage, downloaded.snapshot);
    expect(await readSnapshot(recoveredPage, otherWorkspaceId)).toEqual(otherBefore);
    expect((await readSnapshot(recoveredPage)).workspaces).toHaveLength(2);
    await recoveredPage.reload();
    await expect(recoveredPage.getByRole("button", { name: "Sinking Fund Group", exact: true })).toContainText(groupName);
  } finally {
    await cleanContext.close();
  }
});

test("mobile local recovery preserves data on invalid files or cancel, and the default head lock remains enforced", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const groupName = "Mobile Recovery Group";
  const memberName = "Locked Member";
  const workspaceId = await createGroup(page, groupName);
  await createActiveYear(page);
  await registerMember(page, memberName, 2);
  await expect(page.getByRole("button", { name: "Increase " + memberName + " heads", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Reduce " + memberName + " heads", exact: true })).toBeDisabled();
  await recordOnlyMemberPayment(page, 100);
  const downloaded = await downloadBackup(page);
  const before = await readSnapshot(page);
  const errorToast = page.locator('[data-toast="true"][role="alert"]');

  await chooseLocalBackup(page, { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{invalid JSON") });
  await expect(errorToast).toContainText(/JSON|backup/i);
  await expect(page.getByRole("dialog", { name: RESTORE_EXISTING_TITLE, exact: true })).toHaveCount(0);
  expect(await readSnapshot(page)).toEqual(before);
  await errorToast.getByRole("button", { name: "Dismiss notification", exact: true }).click();

  const foreignOwner = structuredClone(downloaded.snapshot);
  (foreignOwner.records.contributions![0] as ContributionRecord).workspaceId = "another-workspace";
  await chooseLocalBackup(page, {
    name: "wrong-owner.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(foreignOwner)),
  });
  await expect(errorToast).toContainText(/another group/);
  await expect(page.getByRole("dialog", { name: RESTORE_EXISTING_TITLE, exact: true })).toHaveCount(0);
  expect(await readSnapshot(page)).toEqual(before);
  await errorToast.getByRole("button", { name: "Dismiss notification", exact: true }).click();

  await chooseLocalBackup(page, downloaded);
  const replace = page.getByRole("dialog", { name: RESTORE_EXISTING_TITLE, exact: true });
  await expect(replace).toContainText(groupName);
  await expect(replace.getByRole("button", { name: "Replace group data", exact: true })).toBeInViewport();
  await replace.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(replace).toBeHidden();
  expect(await readSnapshot(page)).toEqual(before);

  // Selecting the same file again must work after cancellation.
  await chooseLocalBackup(page, downloaded);
  await replace.getByRole("button", { name: "Replace group data", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expectRestoredRecords(page, downloaded.snapshot);
  await page.goto("/members");
  await expect(page.getByRole("button", { name: "Increase " + memberName + " heads", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Reduce " + memberName + " heads", exact: true })).toBeDisabled();
  expect((await readSnapshot(page, workspaceId)).memberFiscalYears[0].headHistory).toBeUndefined();

  await page.goto("/settings");
  await page.getByRole("button", { name: /^Close year$/i }).click();
  const year = downloaded.snapshot.records.fiscalYears![0] as FiscalYearRecord;
  await page.getByRole("dialog", { name: "Close " + year.name + "?", exact: true })
    .getByRole("button", { name: /^Close fiscal year$/i }).click();
  await expect(page.locator('[data-toast="true"]')).toContainText("Fiscal year closed.");
  await page.goto("/members");
  await expect(page.getByText("Closed · Read-only", { exact: true })).toBeVisible();
  await expect(page.getByText("Not Yet Finalized", { exact: true })).toHaveCount(0);
});
