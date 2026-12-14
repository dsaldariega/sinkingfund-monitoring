import {
  openDatabase,
  STORE_NAMES,
  type StoreName,
  type WorkspaceRecord,
} from "@/lib/db/indexed-db";

export interface WorkspaceBackup {
  format: "sinking-fund-monitoring-workspace";
  version: 1;
  exportedAt: string;
  workspace: WorkspaceRecord;
  records: Partial<Record<Exclude<StoreName, "workspaces">, unknown[]>>;
}

function readRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error ?? new Error("Unable to read workspace backup data."),
      );
  });
}

/** Exports the selected group and all of its financial, policy, and audit records. */
export async function exportWorkspaceBackup(
  workspaceId: string,
): Promise<WorkspaceBackup> {
  if (!workspaceId.trim())
    throw new Error("Select a sinking fund group before creating a backup.");
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readonly");
  const workspacePromise = readRequest<WorkspaceRecord | undefined>(
    transaction.objectStore("workspaces").get(workspaceId),
  );
  const recordPromises = STORE_NAMES.filter(
    (name) => name !== "workspaces",
  ).map(async (name) => {
    const records = await readRequest<Array<{ workspaceId?: string }>>(
      transaction.objectStore(name).getAll(),
    );
    return [
      name,
      records.filter((record) => record.workspaceId === workspaceId),
    ] as const;
  });
  const workspace = await workspacePromise;
  const entries = await Promise.all(recordPromises);
  if (!workspace)
    throw new Error("The selected sinking fund group could not be found.");
  return {
    format: "sinking-fund-monitoring-workspace",
    version: 1,
    exportedAt: new Date().toISOString(),
    workspace,
    records: Object.fromEntries(entries) as WorkspaceBackup["records"],
  };
}


/**
 * Validates an imported backup before any database writes are attempted.
 * Unknown stores and cross-group records are rejected to prevent accidental
 * cross-group data injection or partial restores.
 */
export function validateWorkspaceBackup(value: unknown): WorkspaceBackup {
  if (!value || typeof value !== "object")
    throw new Error("This file is not a valid Sinking Fund Monitoring backup.");
  const candidate = value as Partial<WorkspaceBackup>;
  if (
    candidate.format !== "sinking-fund-monitoring-workspace" ||
    candidate.version !== 1 ||
    !candidate.workspace ||
    typeof candidate.workspace !== "object" ||
    typeof candidate.workspace.id !== "string" ||
    !candidate.workspace.id.trim() ||
    typeof candidate.workspace.name !== "string" ||
    !candidate.workspace.name.trim() ||
    !candidate.records ||
    typeof candidate.records !== "object" ||
    Array.isArray(candidate.records)
  ) {
    throw new Error("The backup format is invalid or is not supported.");
  }

  const allowedStores = STORE_NAMES.filter((name) => name !== "workspaces");
  for (const key of Object.keys(candidate.records)) {
    if (!allowedStores.includes(key as (typeof allowedStores)[number]))
      throw new Error("The backup contains an unsupported data section.");
  }
  for (const storeName of allowedStores) {
    const records = candidate.records[storeName];
    if (records === undefined) continue;
    if (!Array.isArray(records))
      throw new Error("The backup contains an invalid " + storeName + " section.");
    for (const record of records) {
      if (
        !record ||
        typeof record !== "object" ||
        typeof (record as { id?: unknown }).id !== "string" ||
        !(record as { id: string }).id.trim() ||
        (record as { workspaceId?: unknown }).workspaceId !== candidate.workspace.id
      ) {
        throw new Error("The backup contains invalid or mismatched " + storeName + " records.");
      }
    }
  }

  return candidate as WorkspaceBackup;
}

/**
 * Restores one complete group in a single IndexedDB transaction. Existing
 * records are replaced only for the backup's workspace ID; other groups are
 * never touched. No financial records are merged.
 */
export async function restoreWorkspaceBackup(value: unknown): Promise<WorkspaceRecord> {
  const backup = validateWorkspaceBackup(value);
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readwrite");

  const completion = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("The group restore transaction failed."));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("The group restore was cancelled."));
  });

  transaction.objectStore("workspaces").put(backup.workspace);

  for (const storeName of STORE_NAMES) {
    if (storeName === "workspaces") continue;
    const store = transaction.objectStore(storeName);
    const cursorRequest = store.index("by-workspace").openCursor(
      IDBKeyRange.only(backup.workspace.id),
    );
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
        return;
      }
      const records = backup.records[storeName] ?? [];
      for (const record of records) store.put(record);
      if (storeName === "auditLogs") {
        const restoredAt = new Date().toISOString();
        store.put({
          id: crypto.randomUUID(),
          workspaceId: backup.workspace.id,
          action: "Group restored from backup",
          entityType: "workspace",
          entityId: backup.workspace.id,
          details: {
            backupExportedAt: backup.exportedAt,
            restoredAt,
          },
          occurredAt: restoredAt,
          createdAt: restoredAt,
          updatedAt: restoredAt,
        });
      }
    };
  }

  await completion;
  return backup.workspace;
}
