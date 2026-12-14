import {
  openDatabase,
  type MemberRecord,
  type WorkspaceRecord,
  type AuditLogRecord,
} from "@/lib/db/indexed-db";
function normalizeMemberName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}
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
    tx = db.transaction(
      ["workspaces", "fiscalYears", "members", "auditLogs"],
      "readwrite",
    );
  let failure: Error | undefined;
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(failure ?? tx.error ?? new Error("Unable to save member."));
    tx.onabort = () =>
      reject(failure ?? tx.error ?? new Error("Member save was cancelled."));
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
  const activeYearRequest = tx
    .objectStore("fiscalYears")
    .index("by-workspace-status")
    .getAll([workspaceId, "active"]);
  let workspaceLoaded = false;
  let activeYearsLoaded = false;
  let membersLoaded = false;
  let selectedWorkspace: WorkspaceRecord | undefined;
  const existingMembersRequest = tx.objectStore("members").index("by-workspace").getAll(workspaceId);
  const saveWhenReady = () => {
    if (!workspaceLoaded || !activeYearsLoaded || !membersLoaded) return;
    if (!selectedWorkspace || selectedWorkspace.isArchived) {
      failure = new Error("Group was not found or is archived.");
      tx.abort();
      return;
    }
    if (!(activeYearRequest.result as unknown[]).length) {
      failure = new Error(
        "Create and activate a fiscal year before registering members.",
      );
      tx.abort();
      return;
    }
    const duplicate = (existingMembersRequest.result as MemberRecord[]).some(
      (item) => normalizeMemberName(item.name) === normalizeMemberName(name),
    );
    if (duplicate) {
      failure = new Error("A member with this name already exists in the group.");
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
  req.onsuccess = () => {
    selectedWorkspace = req.result as WorkspaceRecord | undefined;
    workspaceLoaded = true;
    saveWhenReady();
  };
  activeYearRequest.onsuccess = () => {
    activeYearsLoaded = true;
    saveWhenReady();
  };
  existingMembersRequest.onsuccess = () => {
    membersLoaded = true;
    saveWhenReady();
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
    tx = db.transaction(["members", "fiscalYears", "auditLogs"], "readwrite");
  let failure: Error | undefined;
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(failure ?? tx.error ?? new Error("Unable to update member."));
    tx.onabort = () =>
      reject(failure ?? tx.error ?? new Error("Member update was cancelled."));
  });
  const req = tx.objectStore("members").get(memberId);
  const existingMembersRequest = tx.objectStore("members").index("by-workspace").getAll(workspaceId);
  const activeYearRequest = tx
    .objectStore("fiscalYears")
    .index("by-workspace-status")
    .getAll([workspaceId, "active"]);
  let saved: MemberRecord | undefined;
  let memberLoaded = false;
  let activeYearsLoaded = false;
  let membersLoaded = false;
  const validateAndUpdate = () => {
    if (!memberLoaded || !activeYearsLoaded || !membersLoaded) return;
    if (!(activeYearRequest.result as unknown[]).length) {
      failure = new Error(
        "Activate a fiscal year before changing member details or status.",
      );
      tx.abort();
      return;
    }
    const old = req.result as MemberRecord | undefined;
    if (!old || old.workspaceId !== workspaceId) {
      tx.abort();
      return;
    }
    const name = changes.name === undefined ? old.name : changes.name.trim(),
      heads = changes.heads ?? old.heads;
    const duplicate = (existingMembersRequest.result as MemberRecord[]).some(
      (item) => item.id !== memberId && normalizeMemberName(item.name) === normalizeMemberName(name),
    );
    if (duplicate) {
      failure = new Error("A member with this name already exists in the group.");
      tx.abort();
      return;
    }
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
  req.onsuccess = () => {
    memberLoaded = true;
    validateAndUpdate();
  };
  activeYearRequest.onsuccess = () => {
    activeYearsLoaded = true;
    validateAndUpdate();
  };
  existingMembersRequest.onsuccess = () => {
    membersLoaded = true;
    validateAndUpdate();
  };
  await done;
  if (!saved) throw new Error("Member was not updated.");
  return saved;
}


/**
 * Permanently removes an inactive member only when no financial records depend on
 * the member. Historical audit entries are intentionally retained.
 */
export async function deleteInactiveMember(
  workspaceId: string,
  memberId: string,
): Promise<void> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(
    ["members", "memberFiscalYears", "contributions", "loans", "auditLogs"],
    "readwrite",
  );
  let failure: Error | undefined;
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(failure ?? tx.error ?? new Error("Unable to delete member."));
    tx.onabort = () => reject(failure ?? tx.error ?? new Error("Member deletion was cancelled."));
  });
  const memberRequest = tx.objectStore("members").get(memberId);
  const contributionsRequest = tx.objectStore("contributions").index("by-workspace").getAll(workspaceId);
  const loansRequest = tx.objectStore("loans").index("by-workspace").getAll(workspaceId);
  const assignmentsRequest = tx.objectStore("memberFiscalYears").index("by-workspace").getAll(workspaceId);
  let ready = 0;
  const apply = () => {
    ready += 1;
    if (ready !== 4) return;
    const member = memberRequest.result as MemberRecord | undefined;
    if (!member || member.workspaceId !== workspaceId) {
      failure = new Error("Member was not found in this group.");
      tx.abort();
      return;
    }
    if (member.status !== "inactive") {
      failure = new Error("Deactivate the member before permanently deleting them.");
      tx.abort();
      return;
    }
    const hasContributions = (contributionsRequest.result as Array<{memberId: string}>)
      .some((item) => item.memberId === memberId);
    const hasLoans = (loansRequest.result as Array<{memberId: string}>)
      .some((item) => item.memberId === memberId);
    if (hasContributions || hasLoans) {
      failure = new Error("This member has financial history. Keep the member inactive to preserve the contribution and loan audit trail.");
      tx.abort();
      return;
    }
    tx.objectStore("members").delete(memberId);
    for (const assignment of assignmentsRequest.result as Array<{id: string; memberId: string}>) {
      if (assignment.memberId === memberId) tx.objectStore("memberFiscalYears").delete(assignment.id);
    }
    const timestamp = now();
    tx.objectStore("auditLogs").add({
      id: id(),
      workspaceId,
      action: "member.deleted",
      entityType: "member",
      entityId: memberId,
      details: { name: member.name, status: member.status },
      occurredAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    } satisfies AuditLogRecord);
  };
  memberRequest.onsuccess = apply;
  contributionsRequest.onsuccess = apply;
  loansRequest.onsuccess = apply;
  assignmentsRequest.onsuccess = apply;
  await done;
}
