import {
  getAllRecords,
  openDatabase,
  putRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
  type AuditLogRecord,
  STORE_NAMES,
} from "@/lib/db/indexed-db";
import {
  createDefaultGroupConfiguration,
  validateGroupConfiguration,
  type GroupConfiguration,
} from "@/lib/db/group-configuration";

export interface CreateWorkspaceInput {
  name: string;
  /** @deprecated PHP is fixed for this application; non-PHP values are rejected. */
  currency?: string;
  description?: string;
}

export interface CreateConfiguredWorkspaceInput {
  name: string;
  description?: string;
  configuration?: GroupConfiguration;
}

function normalizeWorkspaceName(name: string): string {
  const normalized = name.trim();
  if (!normalized) throw new Error("Sinking Fund Group Name is required.");
  if (normalized.length > 80)
    throw new Error("Sinking Fund Group Name must be 80 characters or fewer.");
  return normalized;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** Returns all workspaces owned by this browser profile, newest first. */
export async function listWorkspaces(): Promise<WorkspaceRecord[]> {
  const workspaces = await getAllRecords<WorkspaceRecord>("workspaces");
  return workspaces.sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
}

/** Creates a group and its initial policies atomically in the local database. */
export async function createConfiguredWorkspace(
  input: CreateConfiguredWorkspaceInput,
): Promise<WorkspaceRecord> {
  const name = normalizeWorkspaceName(input.name);
  const configuration = validateGroupConfiguration(
    input.configuration ?? createDefaultGroupConfiguration(),
  );
  const timestamp = nowIso();
  const workspaceId = crypto.randomUUID();
  const workspace: WorkspaceRecord = {
    id: workspaceId,
    name,
    currency: "PHP",
    description: input.description?.trim() || undefined,
    isArchived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const settings: WorkspaceSettingsRecord = {
    id: "workspace-settings:" + workspaceId,
    workspaceId,
    settings: {
      weeklyContributionPerHeadMinor:
        configuration.contributions.amountPerHeadMinor,
      loanMonthlyInterestRatePercent:
        configuration.loans.monthlyInterestRatePercent,
      groupConfiguration: configuration,
    },
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const db = await openDatabase();
  const tx = db.transaction(
    ["workspaces", "workspaceSettings", "auditLogs"],
    "readwrite",
  );
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("Unable to create the sinking fund group."));
    tx.onabort = () =>
      reject(tx.error ?? new Error("Group creation was cancelled."));
  });
  const audit: AuditLogRecord = {
    id: crypto.randomUUID(),
    workspaceId,
    action: "workspace.created",
    entityType: "workspace",
    entityId: workspaceId,
    details: { name, configuration },
    occurredAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  tx.objectStore("workspaces").add(workspace);
  tx.objectStore("workspaceSettings").add(settings);
  tx.objectStore("auditLogs").add(audit);
  await completed;
  return workspace;
}

/** Backward-compatible entry point; currency is fixed to PHP. */
export async function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<WorkspaceRecord> {
  if (input.currency && input.currency.trim().toUpperCase() !== "PHP") {
    throw new Error(
      "Sinking Fund Monitoring supports Philippine Peso (PHP) only.",
    );
  }
  return createConfiguredWorkspace(input);
}

/** Updates workspace metadata without changing its identity or financial records. */
export async function updateWorkspace(
  id: string,
  changes: Pick<CreateWorkspaceInput, "name" | "description"> & {
    currency?: string;
  },
): Promise<WorkspaceRecord> {
  const workspaces = await getAllRecords<WorkspaceRecord>("workspaces");
  const existing = workspaces.find((workspace) => workspace.id === id);
  if (!existing) throw new Error("Workspace was not found.");
  if (changes.currency && changes.currency.trim().toUpperCase() !== "PHP") {
    throw new Error(
      "Sinking Fund Monitoring supports Philippine Peso (PHP) only.",
    );
  }

  const updated: WorkspaceRecord = {
    ...existing,
    name: normalizeWorkspaceName(changes.name),
    currency: "PHP",
    description: changes.description?.trim() || undefined,
    updatedAt: nowIso(),
  };
  await putRecord("workspaces", updated);
  return updated;
}

/** Archives a workspace without deleting or altering its financial history. */
export async function archiveWorkspace(id: string): Promise<WorkspaceRecord> {
  const workspaces = await getAllRecords<WorkspaceRecord>("workspaces");
  const existing = workspaces.find((workspace) => workspace.id === id);
  if (!existing) throw new Error("Workspace was not found.");
  const archived: WorkspaceRecord = {
    ...existing,
    isArchived: true,
    updatedAt: nowIso(),
  };
  await putRecord("workspaces", archived);
  return archived;
}

/**
 * Permanently deletes a group and every record owned by it in one IndexedDB
 * transaction. Callers must obtain explicit confirmation and offer a backup first.
 */
export async function deleteWorkspacePermanently(id: string): Promise<void> {
  if (!id.trim()) throw new Error("Select a sinking fund group first.");
  const database = await openDatabase();
  const storeNames = [...STORE_NAMES];
  const transaction = database.transaction(storeNames, "readwrite");
  const completion = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        transaction.error ??
          new Error("Unable to delete the sinking fund group."),
      );
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Group deletion was cancelled."));
  });

  const workspaceRequest = transaction.objectStore("workspaces").get(id);
  workspaceRequest.onsuccess = () => {
    if (!workspaceRequest.result) {
      transaction.abort();
      return;
    }
    transaction.objectStore("workspaces").delete(id);
  };

  for (const storeName of storeNames) {
    if (storeName === "workspaces") continue;
    const store = transaction.objectStore(storeName);
    const cursorRequest = store
      .index("by-workspace")
      .openCursor(IDBKeyRange.only(id));
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      cursor.delete();
      cursor.continue();
    };
  }

  await completion;
}
