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
