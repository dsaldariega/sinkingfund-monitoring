/**
 * IndexedDB foundation for Sinking Fund Monitoring.
 *
 * This module intentionally contains no UI or business rules. It provides the
 * versioned browser database and small transaction helpers for repositories.
 * Every workspace-owned record must carry workspaceId and be queried through
 * the workspace index rather than reading across workspaces.
 */

export const DATABASE_NAME = "sinking-fund-monitoring";
export const DATABASE_VERSION = 3;

export type CurrencyCode = "PHP";

export const STORE_NAMES = [
  "workspaces",
  "fiscalYears",
  "members",
  "tierSettings",
  "memberFiscalYears",
  "contributions",
  "loans",
  "loanRepayments",
  "auditLogs",
  "workspaceSettings",
  "distributions",
] as const;

export type StoreName = (typeof STORE_NAMES)[number];

export interface BaseRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceOwnedRecord extends BaseRecord {
  workspaceId: string;
}

export interface WorkspaceRecord extends BaseRecord {
  name: string;
  description?: string;
  currency: CurrencyCode;
  isArchived: boolean;
  /** True only for isolated demonstration workspaces. */
  isSample?: boolean;
}

export interface FiscalYearRecord extends WorkspaceOwnedRecord {
  /** Immutable after activation; missing on legacy FYs means weekly Sunday. */
  collectionSchedule?: import("@/lib/db/collection-schedule").CollectionSchedule;
  name: string;
  startsOn: string;
  endsOn: string;
  /** Planned single-day disbursement for this fiscal year. Optional for legacy records. */
  distributionOn?: string;
  memberEnrollment?: "carry-over" | "empty";
  status: "draft" | "active" | "closed";
  maxTotalHeads?: number | null;
  maxHeadsPerMember?: number | null;
  headRestrictionsEnabled?: boolean;
  retentionMonths?: number;
  activatedAt?: string;
  closedAt?: string;
}

export interface MemberRecord extends WorkspaceOwnedRecord {
  name: string;
  heads: number;
  status: "active" | "inactive";
  notes?: string;
}

export interface TierSettingRecord extends WorkspaceOwnedRecord {
  fiscalYearId: string;
  tier: "bronze" | "silver" | "gold";
  settings: Record<string, unknown>;
}

export interface HeadAllocationHistoryEntry {
  effectiveFrom: string;
  allocatedHeads: number;
}

export interface MemberFiscalYearRecord extends WorkspaceOwnedRecord {
  /** Optional on legacy assignments; preserve the status belonging to this fiscal year. */
  memberStatus?: "active" | "inactive";
  fiscalYearId: string;
  memberId: string;
  tier: "bronze" | "silver" | "gold";
  /** Latest target allocation. Use headHistory for dues and counts on a particular date. */
  allocatedHeads: number;
  /** Optional for legacy records; the first entry captures the fiscal-year starting allocation. */
  headHistory?: HeadAllocationHistoryEntry[];
}

export interface ContributionRecord extends WorkspaceOwnedRecord {
  /** Generated human-readable payment reference, preserved in backups. */
  referenceId?: string;
  fiscalYearId: string;
  memberId: string;
  /** Legacy field name: the scheduled collection date for this FY, regardless of frequency. */
  weekStart: string;
  amountMinor: number;
  currency: string;
  paidAt: string;
  reference?: string;
  notes?: string;
}

export interface LoanRecord extends WorkspaceOwnedRecord {
  /** Generated human-readable loan reference, preserved in backups. */
  referenceId?: string;
  fiscalYearId: string;
  memberId: string;
  principalMinor: number;
  interestMinor: number;
  totalDueMinor: number;
  currency: string;
  termMonths: number;
  status: "pending" | "approved" | "rejected" | "active" | "paid" | "cancelled";
}

export interface LoanRepaymentRecord extends WorkspaceOwnedRecord {
  fiscalYearId: string;
  loanId: string;
  memberId: string;
  amountMinor: number;
  currency: string;
  paidAt: string;
  reference?: string;
}

export interface AuditLogRecord extends WorkspaceOwnedRecord {
  fiscalYearId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details: Record<string, unknown>;
  occurredAt: string;
}

export interface WorkspaceSettingsRecord extends WorkspaceOwnedRecord {
  settings: Record<string, unknown>;
}

export interface SinkingFundDistributionRecord extends WorkspaceOwnedRecord {
  fiscalYearId: string;
  memberId: string;
  memberName: string;
  distributionOn: string;
  contributionMinor: number;
  earningsShareMinor: number;
  totalMinor: number;
  currency: CurrencyCode;
  paidAt: string;
  allocationMethod: "contribution_weighted";
}

export type DatabaseRecord =
  | WorkspaceRecord
  | FiscalYearRecord
  | MemberRecord
  | TierSettingRecord
  | MemberFiscalYearRecord
  | ContributionRecord
  | LoanRecord
  | LoanRepaymentRecord
  | AuditLogRecord
  | WorkspaceSettingsRecord
  | SinkingFundDistributionRecord;

const WORKSPACE_SCOPED_STORES: StoreName[] = [
  "fiscalYears",
  "members",
  "tierSettings",
  "memberFiscalYears",
  "contributions",
  "loans",
  "loanRepayments",
  "auditLogs",
  "workspaceSettings",
  "distributions",
];

let databasePromise: Promise<IDBDatabase> | undefined;

function createStore(
  database: IDBDatabase,
  name: StoreName,
  options: IDBObjectStoreParameters = { keyPath: "id" },
): IDBObjectStore {
  return database.createObjectStore(name, options);
}

export function openDatabase(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(
      new Error("IndexedDB is only available in a supported browser."),
    );
  }

  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = (event) => {
      const database = request.result;

      if (!database.objectStoreNames.contains("workspaces")) {
        const store = createStore(database, "workspaces");
        store.createIndex("by-name", "name", { unique: false });
      }

      for (const name of WORKSPACE_SCOPED_STORES) {
        if (database.objectStoreNames.contains(name)) continue;

        const store = createStore(database, name);
        store.createIndex("by-workspace", "workspaceId", { unique: false });

        if (name === "fiscalYears") {
          store.createIndex("by-workspace-status", ["workspaceId", "status"], {
            unique: false,
          });
        }
        if (name === "members") {
          store.createIndex("by-workspace-status", ["workspaceId", "status"], {
            unique: false,
          });
        }
        if (name === "tierSettings" || name === "memberFiscalYears") {
          store.createIndex("by-fiscal-year", "fiscalYearId", {
            unique: false,
          });
        }
        if (name === "contributions") {
          store.createIndex(
            "by-member-week",
            ["workspaceId", "memberId", "weekStart"],
            { unique: false },
          );
          store.createIndex("by-fiscal-year", "fiscalYearId", {
            unique: false,
          });
        }
        if (name === "loans") {
          store.createIndex("by-member", ["workspaceId", "memberId"], {
            unique: false,
          });
          store.createIndex("by-fiscal-year", "fiscalYearId", {
            unique: false,
          });
        }
        if (name === "loanRepayments") {
          store.createIndex("by-loan", ["workspaceId", "loanId"], {
            unique: false,
          });
          store.createIndex("by-fiscal-year", "fiscalYearId", {
            unique: false,
          });
        }
        if (name === "auditLogs") {
          store.createIndex("by-occurred-at", ["workspaceId", "occurredAt"], {
            unique: false,
          });
          store.createIndex("by-fiscal-year", "fiscalYearId", {
            unique: false,
          });
        }
        if (name === "distributions") {
          store.createIndex("by-fiscal-year", "fiscalYearId", { unique: false });
          store.createIndex("by-member", ["workspaceId", "memberId"], { unique: false });
        }
      }

      // Existing Philippine financial records are treated as peso-denominated.
      // This normalizes currency metadata only; it does not convert amounts.
      if (event.oldVersion < 2) {
        for (const name of Array.from(database.objectStoreNames)) {
          const store = request.transaction?.objectStore(name);
          if (!store) continue;
          const cursorRequest = store.openCursor();
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) return;
            const record = cursor.value as Record<string, unknown>;
            if ("currency" in record && record.currency !== "PHP") {
              cursor.update({ ...record, currency: "PHP" });
            }
            cursor.continue();
          };
        }
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = undefined;
      };
      resolve(database);
    };

    request.onerror = () => {
      databasePromise = undefined;
      reject(request.error ?? new Error("Unable to open the local database."));
    };

    request.onblocked = () => {
      databasePromise = undefined;
      reject(
        new Error(
          "The local database upgrade is blocked by another open tab. Close other application tabs and retry.",
        ),
      );
    };
  });

  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("The database request failed."));
  });
}

export async function getRecord<T>(
  storeName: StoreName,
  id: string,
): Promise<T | undefined> {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, "readonly");
  return requestResult<T | undefined>(
    transaction.objectStore(storeName).get(id),
  );
}

export async function getAllRecords<T>(storeName: StoreName): Promise<T[]> {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, "readonly");
  return requestResult<T[]>(transaction.objectStore(storeName).getAll());
}

export async function getWorkspaceRecords<T extends WorkspaceOwnedRecord>(
  storeName: Exclude<StoreName, "workspaces">,
  workspaceId: string,
): Promise<T[]> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction(storeName, "readonly");
  const index = transaction.objectStore(storeName).index("by-workspace");
  return requestResult<T[]>(index.getAll(IDBKeyRange.only(workspaceId)));
}

export async function putRecord<T extends DatabaseRecord>(
  storeName: StoreName,
  record: T,
): Promise<void> {
  if (
    storeName !== "workspaces" &&
    !("workspaceId" in record && record.workspaceId)
  ) {
    throw new Error("Workspace-owned records must include a workspaceId.");
  }

  const database = await openDatabase();
  const transaction = database.transaction(storeName, "readwrite");
  const completion = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        transaction.error ?? new Error("The database transaction failed."),
      );
    transaction.onabort = () =>
      reject(
        transaction.error ?? new Error("The database transaction was aborted."),
      );
  });

  transaction.objectStore(storeName).put(record);
  await completion;
}

export async function deleteRecord(
  storeName: StoreName,
  id: string,
): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, "readwrite");
  const completion = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        transaction.error ?? new Error("The database transaction failed."),
      );
    transaction.onabort = () =>
      reject(
        transaction.error ?? new Error("The database transaction was aborted."),
      );
  });

  transaction.objectStore(storeName).delete(id);
  await completion;
}
