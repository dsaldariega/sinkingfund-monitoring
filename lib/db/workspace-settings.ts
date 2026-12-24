import {
  openDatabase,
  getWorkspaceRecords,
  type FiscalYearRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import { resolveGroupCollectionSchedule, type GroupConfiguration } from "@/lib/db/group-configuration";
import type { CollectionSchedule } from "@/lib/db/collection-schedule";

export interface WorkspaceFinancialSettings {
  weeklyContributionPerHeadMinor: number;
  loanMonthlyInterestRatePercent: number;
}

export const DEFAULT_WORKSPACE_FINANCIAL_SETTINGS: WorkspaceFinancialSettings =
  {
    weeklyContributionPerHeadMinor: 5000,
    loanMonthlyInterestRatePercent: 5,
  };

const SETTINGS_ID = (workspaceId: string) =>
  "workspace-settings:" + workspaceId;
const timestamp = () => new Date().toISOString();

function financialValues(settings: Record<string, unknown>): Partial<WorkspaceFinancialSettings> {
  const configuration = settings.groupConfiguration as GroupConfiguration | undefined;
  return {
    weeklyContributionPerHeadMinor: Number(settings.weeklyContributionPerHeadMinor ??
      configuration?.contributions.amountPerHeadMinor ?? DEFAULT_WORKSPACE_FINANCIAL_SETTINGS.weeklyContributionPerHeadMinor),
    loanMonthlyInterestRatePercent: Number(settings.loanMonthlyInterestRatePercent ??
      configuration?.loans.monthlyInterestRatePercent ?? DEFAULT_WORKSPACE_FINANCIAL_SETTINGS.loanMonthlyInterestRatePercent),
  };
}

function validateSettings(
  input: Partial<WorkspaceFinancialSettings>,
): WorkspaceFinancialSettings {
  const weeklyContributionPerHeadMinor =
    input.weeklyContributionPerHeadMinor ??
    DEFAULT_WORKSPACE_FINANCIAL_SETTINGS.weeklyContributionPerHeadMinor;
  const loanMonthlyInterestRatePercent =
    input.loanMonthlyInterestRatePercent ??
    DEFAULT_WORKSPACE_FINANCIAL_SETTINGS.loanMonthlyInterestRatePercent;
  if (
    !Number.isSafeInteger(weeklyContributionPerHeadMinor) ||
    weeklyContributionPerHeadMinor <= 0
  ) {
    throw new Error(
      "Weekly contribution per head must be a positive whole number of minor currency units.",
    );
  }
  if (
    !Number.isFinite(loanMonthlyInterestRatePercent) ||
    loanMonthlyInterestRatePercent < 0 ||
    loanMonthlyInterestRatePercent > 100
  ) {
    throw new Error(
      "Monthly loan interest rate must be between 0 and 100 percent.",
    );
  }
  return { weeklyContributionPerHeadMinor, loanMonthlyInterestRatePercent };
}

function transactionComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("Unable to save workspace settings."));
    tx.onabort = () =>
      reject(tx.error ?? new Error("Workspace settings update was aborted."));
  });
}

/** Read an explicitly opted-in setup preference without changing older groups. */
export async function getWorkspaceDefaultCollectionSchedule(workspaceId: string): Promise<CollectionSchedule> {
  const rows = await getWorkspaceRecords<WorkspaceSettingsRecord>("workspaceSettings", workspaceId);
  return resolveGroupCollectionSchedule(rows.find(row => row.workspaceId === workspaceId)?.settings.groupConfiguration as GroupConfiguration | undefined);
}

/** Returns financial policy settings for one workspace, using legacy defaults when not configured. */
export async function getWorkspaceFinancialSettings(
  workspaceId: string,
): Promise<WorkspaceFinancialSettings> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(["workspaces", "workspaceSettings"], "readonly");
  const workspaceRequest = tx.objectStore("workspaces").get(workspaceId);
  const settingsRequest = tx
    .objectStore("workspaceSettings")
    .index("by-workspace")
    .getAll(workspaceId);
  const [workspace, settings] = await Promise.all([
    new Promise<WorkspaceRecord | undefined>((resolve, reject) => {
      workspaceRequest.onsuccess = () => resolve(workspaceRequest.result);
      workspaceRequest.onerror = () => reject(workspaceRequest.error);
    }),
    new Promise<WorkspaceSettingsRecord[]>((resolve, reject) => {
      settingsRequest.onsuccess = () => resolve(settingsRequest.result);
      settingsRequest.onerror = () => reject(settingsRequest.error);
    }),
  ]);
  if (!workspace || workspace.isArchived)
    throw new Error("Workspace was not found or is archived.");
  const record = settings.find((item) => item.workspaceId === workspaceId);
  return validateSettings(
    financialValues(record?.settings ?? {}),
  );
}

/** Updates financial policy for one workspace; other workspace settings are preserved. */
export async function updateWorkspaceFinancialSettings(
  workspaceId: string,
  changes: Partial<WorkspaceFinancialSettings>,
): Promise<WorkspaceFinancialSettings> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(
    ["workspaces", "workspaceSettings", "fiscalYears"],
    "readwrite",
  );
  const done = transactionComplete(tx);
  const workspaces = tx.objectStore("workspaces");
  const settingsStore = tx.objectStore("workspaceSettings");
  const fiscalYearsStore = tx.objectStore("fiscalYears");
  const workspaceRequest = workspaces.get(workspaceId);
  const settingsRequest = settingsStore
    .index("by-workspace")
    .getAll(workspaceId);
  const fiscalYearsRequest = fiscalYearsStore
    .index("by-workspace")
    .getAll(workspaceId);
  let ready = 0;
  let failureMessage: string | undefined;
  let merged: WorkspaceFinancialSettings | undefined;
  const apply = () => {
    ready += 1;
    if (ready !== 3) return;
    const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
    const existingRecords = settingsRequest.result as WorkspaceSettingsRecord[];
    const fiscalYears = fiscalYearsRequest.result as FiscalYearRecord[];
    if (!workspace || workspace.isArchived) {
      failureMessage = "Workspace was not found or is archived.";
      tx.abort();
      return;
    }
    if (fiscalYears.some((item) => item.status !== "draft" || item.activatedAt || item.closedAt)) {
      failureMessage =
        "Group financial rules are locked once a fiscal year has been activated. Create a separately approved fiscal-year policy to change rates in the future.";
      tx.abort();
      return;
    }
    const existing = existingRecords.find(
      (item) => item.workspaceId === workspaceId,
    );
    try {
      merged = validateSettings({
        ...financialValues(existing?.settings ?? {}),
        ...changes,
      });
      const now = timestamp();
      const groupConfiguration = existing?.settings.groupConfiguration as GroupConfiguration | undefined;
      const record: WorkspaceSettingsRecord = {
        id: existing?.id ?? SETTINGS_ID(workspaceId),
        workspaceId,
        settings: {
          ...(existing?.settings ?? {}),
          ...merged,
          ...(groupConfiguration ? {
            groupConfiguration: {
              ...groupConfiguration,
              contributions: {
                ...groupConfiguration.contributions,
                amountPerHeadMinor: merged.weeklyContributionPerHeadMinor,
              },
              loans: {
                ...groupConfiguration.loans,
                monthlyInterestRatePercent: merged.loanMonthlyInterestRatePercent,
              },
            },
          } : {}),
        },
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      settingsStore.put(record);
    } catch (error) {
      failureMessage =
        error instanceof Error ? error.message : "Invalid workspace settings.";
      tx.abort();
    }
  };
  workspaceRequest.onsuccess = apply;
  settingsRequest.onsuccess = apply;
  fiscalYearsRequest.onsuccess = apply;
  workspaceRequest.onerror = () => {
    failureMessage = "Unable to read the workspace.";
    tx.abort();
  };
  settingsRequest.onerror = () => {
    failureMessage = "Unable to read workspace settings.";
    tx.abort();
  };
  fiscalYearsRequest.onerror = () => {
    failureMessage = "Unable to read fiscal-year policy history.";
    tx.abort();
  };
  try {
    await done;
  } catch (error) {
    if (failureMessage) throw new Error(failureMessage);
    throw error;
  }
  if (!merged) throw new Error("Workspace settings were not updated.");
  return merged;
}
