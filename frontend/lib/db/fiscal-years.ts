import {
  getWorkspaceRecords,
  openDatabase,
  type FiscalYearRecord,
  type TierSettingRecord,
  type WorkspaceRecord,
} from "@/lib/db/indexed-db";

export interface CreateFiscalYearInput {
  name: string;
  startsOn: string;
  endsOn: string;
}

const DEFAULT_TIERS: Array<{
  tier: TierSettingRecord["tier"];
  settings: Record<string, unknown>;
}> = [
  {
    tier: "bronze",
    settings: {
      displayName: "Bronze",
      enabled: true,
      loanEligible: true,
      loanLimitMode: "member_contribution",
      maxHeadsPerMember: null,
    },
  },
  {
    tier: "silver",
    settings: {
      displayName: "Silver",
      enabled: true,
      loanEligible: true,
      loanLimitMode: "member_contribution",
      maxHeadsPerMember: null,
    },
  },
  {
    tier: "gold",
    settings: {
      displayName: "Gold",
      enabled: true,
      loanEligible: true,
      loanLimitMode: "total_contribution",
      maxHeadsPerMember: null,
    },
  },
];

function timestamp(): string {
  return new Date().toISOString();
}

function normalizeName(value: string): string {
  const name = value.trim();
  if (!name) throw new Error("Fiscal year name is required.");
  if (name.length > 40) {
    throw new Error("Fiscal year name must be 40 characters or fewer.");
  }
  return name;
}

function normalizeDate(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(label + " must use YYYY-MM-DD.");
  }

  const parsed = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(label + " must be a valid calendar date.");
  }

  return value;
}

function makeId(): string {
  return crypto.randomUUID();
}

function transactionError(transaction: IDBTransaction): Error {
  return transaction.error ?? new Error("The local database transaction failed.");
}

/** Lists fiscal years for one workspace only, newest start date first. */
export async function listFiscalYears(workspaceId: string): Promise<FiscalYearRecord[]> {
  const records = await getWorkspaceRecords<FiscalYearRecord>("fiscalYears", workspaceId);
  return records.sort((left, right) => right.startsOn.localeCompare(left.startsOn));
}

/** Returns the active fiscal year for a workspace, if one exists. */
export async function getActiveFiscalYear(
  workspaceId: string,
): Promise<FiscalYearRecord | undefined> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction("fiscalYears", "readonly");
  const index = transaction.objectStore("fiscalYears").index("by-workspace-status");
  const request = index.getAll([workspaceId, "active"]);

  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result[0] as FiscalYearRecord | undefined);
    request.onerror = () => reject(request.error ?? transactionError(transaction));
    transaction.onabort = () => reject(transactionError(transaction));
  });
}

/**
 * Creates a fiscal year and its default Bronze/Silver/Gold settings atomically.
 * The first fiscal year in a workspace becomes active, matching the legacy
 * workflow. A second active fiscal year is never created implicitly.
 */
export async function createFiscalYear(
  workspaceId: string,
  input: CreateFiscalYearInput,
): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const name = normalizeName(input.name);
  const startsOn = normalizeDate(input.startsOn, "Start date");
  const endsOn = normalizeDate(input.endsOn, "End date");
  if (startsOn > endsOn) {
    throw new Error("Start date must be before or equal to end date.");
  }

  const database = await openDatabase();
  const transaction = database.transaction(
    ["workspaces", "fiscalYears", "tierSettings"],
    "readwrite",
  );
  const workspaceStore = transaction.objectStore("workspaces");
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");

  return new Promise((resolve, reject) => {
    let created: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    const fail = (error: Error) => {
      failure = error;
      transaction.abort();
    };

    const workspaceRequest = workspaceStore.get(workspaceId);
    workspaceRequest.onsuccess = () => {
      const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
      if (!workspace || workspace.isArchived) {
        fail(new Error("The selected workspace was not found or is archived."));
        return;
      }

      const activeRequest = fiscalYearStore
        .index("by-workspace-status")
        .getAll([workspaceId, "active"]);

      activeRequest.onsuccess = () => {
        if (activeRequest.result.length > 0) {
          fail(new Error("Close the current fiscal year before creating another one."));
          return;
        }

        const now = timestamp();
        created = {
          id: makeId(),
          workspaceId,
          name,
          startsOn,
          endsOn,
          status: "active",
          createdAt: now,
          updatedAt: now,
        };

        fiscalYearStore.add(created);
        for (const tier of DEFAULT_TIERS) {
          const setting: TierSettingRecord = {
            id: makeId(),
            workspaceId,
            fiscalYearId: created.id,
            tier: tier.tier,
            settings: tier.settings,
            createdAt: now,
            updatedAt: now,
          };
          tierStore.add(setting);
        }
      };

      activeRequest.onerror = () =>
        fail(activeRequest.error ?? new Error("Unable to check active fiscal years."));
    };

    workspaceRequest.onerror = () =>
      fail(workspaceRequest.error ?? new Error("Unable to read the selected workspace."));
    transaction.oncomplete = () => {
      if (created) resolve(created);
      else reject(new Error("The fiscal year was not created."));
    };
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Activates a fiscal year only when no other fiscal year is active in the workspace. */
export async function activateFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction("fiscalYears", "readwrite");
  const store = transaction.objectStore("fiscalYears");
  const request = store.index("by-workspace").getAll(workspaceId);

  return new Promise((resolve, reject) => {
    let activated: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    request.onsuccess = () => {
      const years = request.result as FiscalYearRecord[];
      const target = years.find((year) => year.id === fiscalYearId);
      if (!target) {
        failure = new Error("Fiscal year was not found in the selected workspace.");
        transaction.abort();
        return;
      }

      const otherActive = years.find(
        (year) => year.status === "active" && year.id !== fiscalYearId,
      );
      if (otherActive) {
        failure = new Error("Another fiscal year is already active. Close it before activating this fiscal year.");
        transaction.abort();
        return;
      }

      activated = { ...target, status: "active", updatedAt: timestamp() };
      store.put(activated);
    };

    request.onerror = () => {
      failure = request.error ?? new Error("Unable to read fiscal years.");
      transaction.abort();
    };
    transaction.oncomplete = () => {
      if (activated) resolve(activated);
      else reject(new Error("The fiscal year could not be activated."));
    };
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Closes a fiscal year without deleting its financial history. */
export async function closeFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction("fiscalYears", "readwrite");
  const store = transaction.objectStore("fiscalYears");
  const request = store.get(fiscalYearId);

  return new Promise((resolve, reject) => {
    let closed: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    request.onsuccess = () => {
      const existing = request.result as FiscalYearRecord | undefined;
      if (!existing || existing.workspaceId !== workspaceId) {
        failure = new Error("Fiscal year was not found in the selected workspace.");
        transaction.abort();
        return;
      }

      closed = { ...existing, status: "closed", updatedAt: timestamp() };
      store.put(closed);
    };

    request.onerror = () => {
      failure = request.error ?? new Error("Unable to read the fiscal year.");
      transaction.abort();
    };
    transaction.oncomplete = () => {
      if (closed) resolve(closed);
      else reject(new Error("The fiscal year could not be closed."));
    };
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}
