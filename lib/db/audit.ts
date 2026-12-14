import { openDatabase, type AuditLogRecord } from "@/lib/db/indexed-db";

export interface AuditQuery {
  fiscalYearId?: string;
  action?: string;
  entityType?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}
export interface AuditPage {
  items: AuditLogRecord[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

function validDate(value: string, label: string): void {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(new Date(value + "T00:00:00.000Z").getTime())
  ) {
    throw new Error(label + " must be a valid YYYY-MM-DD date.");
  }
}

/** Reads newest-first audit history, scoped to the selected workspace and optional filters. */
export async function getAuditHistory(
  workspaceId: string,
  query: AuditQuery = {},
): Promise<AuditPage> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200)
    throw new Error("Audit page size must be between 1 and 200.");
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw new Error("Audit offset must be zero or greater.");
  if (query.from) validDate(query.from, "Start date");
  if (query.to) validDate(query.to, "End date");
  if (query.from && query.to && query.from > query.to)
    throw new Error("Start date cannot be after end date.");
  const db = await openDatabase();
  const tx = db.transaction("auditLogs", "readonly");
  const request = tx
    .objectStore("auditLogs")
    .index("by-workspace")
    .getAll(workspaceId);
  const records = await new Promise<AuditLogRecord[]>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Unable to load audit history."));
  });
  const filtered = records
    .filter((item) => item.workspaceId === workspaceId)
    .filter(
      (item) => !query.fiscalYearId || item.fiscalYearId === query.fiscalYearId,
    )
    .filter((item) => !query.action || item.action === query.action)
    .filter((item) => !query.entityType || item.entityType === query.entityType)
    .filter((item) => !query.from || item.occurredAt.slice(0, 10) >= query.from)
    .filter((item) => !query.to || item.occurredAt.slice(0, 10) <= query.to)
    .sort(
      (a, b) =>
        b.occurredAt.localeCompare(a.occurredAt) ||
        b.createdAt.localeCompare(a.createdAt),
    );
  const items = filtered.slice(offset, offset + limit);
  return {
    items,
    total: filtered.length,
    limit,
    offset,
    hasMore: offset + items.length < filtered.length,
  };
}
