import {
  openDatabase,
  type MemberRecord,
  type WorkspaceRecord,
  type AuditLogRecord,
} from "@/lib/db/indexed-db";
const now = () => new Date().toISOString(),
  id = () => crypto.randomUUID();
export async function listMembers(
  workspaceId: string,
): Promise<MemberRecord[]> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase(),
    tx = db.transaction("members", "readonly"),
    req = tx.objectStore("members").index("by-workspace").getAll(workspaceId);
  return new Promise((resolve, reject) => {
    req.onsuccess = () =>
      resolve(
        (req.result as MemberRecord[])
          .filter((x) => x.workspaceId === workspaceId)
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    req.onerror = () =>
      reject(req.error ?? new Error("Unable to load members."));
  });
}
export async function createMember(
  workspaceId: string,
  input: { name: string; heads: number; notes?: string },
): Promise<MemberRecord> {
  const name = input.name.trim();
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  if (!name || name.length > 100)
    throw new Error("Member name is required (maximum 100 characters).");
  if (
    !Number.isSafeInteger(input.heads) ||
    input.heads < 1 ||
    input.heads > 10000
  )
    throw new Error("Heads must be a whole number from 1 to 10,000.");
  const db = await openDatabase(),
    tx = db.transaction(["workspaces", "members", "auditLogs"], "readwrite");
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Unable to save member."));
    tx.onabort = () =>
      reject(tx.error ?? new Error("Member save was cancelled."));
  });
  const t = now(),
    member: MemberRecord = {
      id: id(),
      workspaceId,
      name,
      heads: input.heads,
      status: "active",
      ...(input.notes?.trim()
        ? { notes: input.notes.trim().slice(0, 500) }
        : {}),
      createdAt: t,
      updatedAt: t,
    };
  const req = tx.objectStore("workspaces").get(workspaceId);
  req.onsuccess = () => {
    const w = req.result as WorkspaceRecord | undefined;
    if (!w || w.isArchived) {
      tx.abort();
      return;
    }
    tx.objectStore("members").add(member);
    tx.objectStore("auditLogs").add({
      id: id(),
      workspaceId,
      action: "member.created",
      entityType: "member",
      entityId: member.id,
      details: { name, heads: input.heads },
      occurredAt: t,
      createdAt: t,
      updatedAt: t,
    } satisfies AuditLogRecord);
  };
  await done;
  return member;
}
export async function updateMember(
  workspaceId: string,
  memberId: string,
  changes: {
    name?: string;
    heads?: number;
    notes?: string;
    status?: "active" | "inactive";
  },
): Promise<MemberRecord> {
  const db = await openDatabase(),
    tx = db.transaction(["members", "auditLogs"], "readwrite"),
    done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Unable to update member."));
      tx.onabort = () =>
        reject(tx.error ?? new Error("Member update was cancelled."));
    });
  const req = tx.objectStore("members").get(memberId);
  let saved: MemberRecord | undefined;
  req.onsuccess = () => {
    const old = req.result as MemberRecord | undefined;
    if (!old || old.workspaceId !== workspaceId) {
      tx.abort();
      return;
    }
    const name = changes.name === undefined ? old.name : changes.name.trim(),
      heads = changes.heads ?? old.heads;
    if (
      !name ||
      name.length > 100 ||
      !Number.isSafeInteger(heads) ||
      heads < 1 ||
      heads > 10000
    ) {
      tx.abort();
      return;
    }
    const t = now();
    saved = {
      ...old,
      name,
      heads,
      status: changes.status ?? old.status,
      notes:
        changes.notes === undefined
          ? old.notes
          : changes.notes.trim().slice(0, 500) || undefined,
      updatedAt: t,
    };
    tx.objectStore("members").put(saved);
    tx.objectStore("auditLogs").add({
      id: id(),
      workspaceId,
      action: "member.updated",
      entityType: "member",
      entityId: memberId,
      details: { name, heads, status: saved.status },
      occurredAt: t,
      createdAt: t,
      updatedAt: t,
    } satisfies AuditLogRecord);
  };
  await done;
  if (!saved) throw new Error("Member was not updated.");
  return saved;
}
