import {
  getAllRecords,
  putRecord,
  type WorkspaceRecord,
} from "@/lib/db/indexed-db";

export interface CreateWorkspaceInput {
  name: string;
  currency: string;
  description?: string;
}

function normalizeWorkspaceName(name: string): string {
  const normalized = name.trim();
  if (!normalized) throw new Error("Workspace name is required.");
  if (normalized.length > 80) throw new Error("Workspace name must be 80 characters or fewer.");
  return normalized;
}

function normalizeCurrency(currency: string): string {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) {
    throw new Error("Currency must be a valid three-letter currency code, such as PHP.");
  }
  return normalized;
}

function nowIso(): string {
  return new Date().toISOString();
}

/** Returns all workspaces owned by this browser profile, newest first. */
export async function listWorkspaces(): Promise<WorkspaceRecord[]> {
  const workspaces = await getAllRecords<WorkspaceRecord>("workspaces");
  return workspaces.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

/** Creates a new independent workspace with no copied financial records. */
export async function createWorkspace(input: CreateWorkspaceInput): Promise<WorkspaceRecord> {
  const timestamp = nowIso();
  const workspace: WorkspaceRecord = {
    id: crypto.randomUUID(),
    name: normalizeWorkspaceName(input.name),
    currency: normalizeCurrency(input.currency),
    description: input.description?.trim() || undefined,
    isArchived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  await putRecord("workspaces", workspace);
  return workspace;
}

/** Updates workspace metadata without changing its identity or financial records. */
export async function updateWorkspace(
  id: string,
  changes: Pick<CreateWorkspaceInput, "name" | "currency" | "description">,
): Promise<WorkspaceRecord> {
  const workspaces = await getAllRecords<WorkspaceRecord>("workspaces");
  const existing = workspaces.find((workspace) => workspace.id === id);

  if (!existing) throw new Error("Workspace was not found.");

  const updated: WorkspaceRecord = {
    ...existing,
    name: normalizeWorkspaceName(changes.name),
    currency: normalizeCurrency(changes.currency),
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
