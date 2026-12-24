import {
  openDatabase,
  type MemberRecord,
  type WorkspaceRecord,
  type AuditLogRecord,
  type FiscalYearRecord,
  type MemberFiscalYearRecord,
  type TierSettingRecord,
  type WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import type { GroupConfiguration } from "@/lib/db/group-configuration";
import { chooseInitialTier, planActivationAssignments, validateMemberAllocation } from "@/lib/db/member-allocation";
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
export interface CreateMemberInput {
  name: string;
  heads: number;
  notes?: string;
  fiscalYearId?: string;
  tier?: TierSettingRecord["tier"];
}

/** Creates the profile, active-year assignment, and audit together or saves nothing. */
export async function createMember(workspaceId: string, input: CreateMemberInput): Promise<MemberRecord> {
  const name = input.name.trim();
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  validateProfile(name, input.heads);
  const t = now();
  const member: MemberRecord = {
    id: id(), workspaceId, name, heads: input.heads, status: "active",
    ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 500) } : {}),
    createdAt: t, updatedAt: t,
  };
  const db = await openDatabase();
  const tx = db.transaction(
    ["workspaces", "fiscalYears", "members", "memberFiscalYears", "tierSettings", "workspaceSettings", "auditLogs"],
    "readwrite",
  );
  const workspaceRequest = tx.objectStore("workspaces").get(workspaceId);
  const yearsRequest = tx.objectStore("fiscalYears").index("by-workspace").getAll(workspaceId);
  const membersRequest = tx.objectStore("members").index("by-workspace").getAll(workspaceId);
  const assignmentsRequest = tx.objectStore("memberFiscalYears").index("by-workspace").getAll(workspaceId);
  const tiersRequest = tx.objectStore("tierSettings").index("by-workspace").getAll(workspaceId);
  const settingsRequest = tx.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);
  await new Promise<void>((resolve, reject) => {
    let ready = 0;
    let failure: Error | undefined;
    const apply = () => {
      if (++ready !== 6) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("Group was not found or is archived.");
        const activeYears = (yearsRequest.result as FiscalYearRecord[]).filter((year) => year.workspaceId === workspaceId && year.status === "active");
        if (activeYears.length !== 1 || (input.fiscalYearId && input.fiscalYearId !== activeYears[0].id)) {
          throw new Error("Create and activate the selected fiscal year before registering members.");
        }
        const fiscalYear = activeYears[0];
        const members = membersRequest.result as MemberRecord[];
        if (members.some((item) => normalizeMemberName(item.name) === normalizeMemberName(name))) {
          throw new Error("A member with this name already exists in the group.");
        }
        const allocation = {
          workspaceId, fiscalYear, member, members,
          assignments: assignmentsRequest.result as MemberFiscalYearRecord[],
          tiers: tiersRequest.result as TierSettingRecord[],
          groupConfiguration: (settingsRequest.result as WorkspaceSettingsRecord[])
            .find((item) => item.workspaceId === workspaceId)?.settings.groupConfiguration as GroupConfiguration | undefined,
          allocatedHeads: input.heads,
        };
        const tier = input.tier ?? chooseInitialTier(allocation);
        validateMemberAllocation({ ...allocation, tier });
        tx.objectStore("members").add(member);
        tx.objectStore("memberFiscalYears").add({
          id: fiscalYear.id + ":" + member.id, workspaceId, fiscalYearId: fiscalYear.id,
          memberId: member.id, tier, allocatedHeads: input.heads, memberStatus: "active", createdAt: t, updatedAt: t,
        } satisfies MemberFiscalYearRecord);
        tx.objectStore("auditLogs").add({
          id: id(), workspaceId, fiscalYearId: fiscalYear.id,
          action: "member.created", entityType: "member", entityId: member.id,
          details: { name, heads: input.heads, tier }, occurredAt: t, createdAt: t, updatedAt: t,
        } satisfies AuditLogRecord);
      } catch (error) {
        failure = error instanceof Error ? error : new Error("Unable to save member.");
        tx.abort();
      }
    };
    for (const request of [workspaceRequest, yearsRequest, membersRequest, assignmentsRequest, tiersRequest, settingsRequest]) request.onsuccess = apply;
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(failure ?? tx.error ?? new Error("Unable to save member."));
    tx.onabort = () => reject(failure ?? tx.error ?? new Error("Member save was cancelled."));
  });
  return member;
}

function validateProfile(name: string, heads: number): void {
  if (!name || name.length > 100) throw new Error("Member name is required (maximum 100 characters).");
  if (!Number.isSafeInteger(heads) || heads < 1 || heads > 10000) {
    throw new Error("Heads must be a whole number from 1 to 10,000.");
  }
}

export async function updateMember(
  workspaceId: string,
  memberId: string,
  changes: { name?: string; heads?: number; notes?: string; status?: "active" | "inactive"; fiscalYearId?: string },
): Promise<MemberRecord> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(
    ["workspaces", "members", "fiscalYears", "memberFiscalYears", "tierSettings", "workspaceSettings", "auditLogs"],
    "readwrite",
  );
  const workspaceRequest = tx.objectStore("workspaces").get(workspaceId);
  const membersRequest = tx.objectStore("members").index("by-workspace").getAll(workspaceId);
  const yearsRequest = tx.objectStore("fiscalYears").index("by-workspace").getAll(workspaceId);
  const assignmentsRequest = tx.objectStore("memberFiscalYears").index("by-workspace").getAll(workspaceId);
  const tiersRequest = tx.objectStore("tierSettings").index("by-workspace").getAll(workspaceId);
  const settingsRequest = tx.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);
  let saved: MemberRecord | undefined;
  await new Promise<void>((resolve, reject) => {
    let ready = 0;
    let failure: Error | undefined;
    const apply = () => {
      if (++ready !== 6) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("Group was not found or is archived.");
        const fiscalYears = yearsRequest.result as FiscalYearRecord[];
        const activeYears = fiscalYears.filter((year) => year.workspaceId === workspaceId && year.status === "active");
        if (activeYears.length !== 1 || (changes.fiscalYearId && changes.fiscalYearId !== activeYears[0].id)) throw new Error("Select the active fiscal year before changing member details or status.");
        const fiscalYear = activeYears[0];
        const members = membersRequest.result as MemberRecord[];
        const old = members.find((item) => item.id === memberId && item.workspaceId === workspaceId);
        if (!old) throw new Error("Member was not found in this group.");
        const name = changes.name === undefined ? old.name : changes.name.trim();
        const heads = changes.heads ?? old.heads;
        validateProfile(name, heads);
        const assignments = assignmentsRequest.result as MemberFiscalYearRecord[];
        const currentAssignment = assignments.find((item) => item.workspaceId === workspaceId &&
          item.fiscalYearId === fiscalYear.id && item.memberId === memberId);
        if (changes.fiscalYearId && !currentAssignment) throw new Error("Enroll this member in the selected fiscal year first.");
        const previousStatus = currentAssignment?.memberStatus ?? old.status;
        if (changes.heads !== undefined && heads !== old.heads && currentAssignment) {
          throw new Error("Change heads through the fiscal-year member allocation controls. Profile heads cannot replace an existing fiscal-year allocation.");
        }
        if (changes.status !== undefined && !["active", "inactive"].includes(changes.status)) throw new Error("Choose an active or inactive member status.");
        if (members.some((item) => item.id !== memberId && normalizeMemberName(item.name) === normalizeMemberName(name))) {
          throw new Error("A member with this name already exists in the group.");
        }
        const t = now();
        saved = { ...old, name, heads, status: changes.status ?? previousStatus,
          notes: changes.notes === undefined ? old.notes : changes.notes.trim().slice(0, 500) || undefined,
          updatedAt: t,
        };
        // Recheck capacity before reactivation; deactivation never rewrites old allocations.
        if (saved.status === "active" && (previousStatus !== "active" || changes.heads !== undefined)) {
          const tiers = tiersRequest.result as TierSettingRecord[];
          const groupConfiguration = (settingsRequest.result as WorkspaceSettingsRecord[])
            .find((item) => item.workspaceId === workspaceId)?.settings.groupConfiguration as GroupConfiguration | undefined;
          let assignment = currentAssignment;
          if (!assignment) {
            assignment = planActivationAssignments({ workspaceId, fiscalYear: { ...fiscalYear, memberEnrollment: undefined }, tiers, members: [saved], assignments, fiscalYears, groupConfiguration, timestamp: t })[0];
          }
          if (!assignment) throw new Error("A fiscal-year allocation is required before reactivating this member.");
          validateMemberAllocation({ workspaceId, fiscalYear, member: saved, members, assignments, tiers,
            groupConfiguration, tier: assignment.tier, allocatedHeads: assignment.allocatedHeads, headHistory: assignment.headHistory });
          if (changes.heads !== undefined && !currentAssignment) {
            validateMemberAllocation({ workspaceId, fiscalYear, member: saved, members, assignments, tiers, groupConfiguration, tier: assignment.tier, allocatedHeads: heads });
          }
          if (!assignments.some((item) => item.id === assignment.id)) tx.objectStore("memberFiscalYears").add(assignment);
        }
        if (changes.status !== undefined || saved.status !== old.status) {
          for (const assignment of assignments) {
            if (assignment.workspaceId !== workspaceId || assignment.memberId !== memberId) continue;
            if (assignment.fiscalYearId === fiscalYear.id) {
              tx.objectStore("memberFiscalYears").put({ ...assignment, memberStatus: saved.status, updatedAt: t });
            } else if (assignment.memberStatus === undefined) {
              tx.objectStore("memberFiscalYears").put({ ...assignment, memberStatus: old.status });
            }
          }
        }
        tx.objectStore("members").put(saved);
        tx.objectStore("auditLogs").add({
          id: id(), workspaceId, fiscalYearId: fiscalYear.id,
          action: "member.updated", entityType: "member", entityId: memberId,
          details: { name, heads, status: saved.status }, occurredAt: t, createdAt: t, updatedAt: t,
        } satisfies AuditLogRecord);
      } catch (error) {
        failure = error instanceof Error ? error : new Error("Unable to update member.");
        tx.abort();
      }
    };
    for (const request of [workspaceRequest, membersRequest, yearsRequest, assignmentsRequest, tiersRequest, settingsRequest]) request.onsuccess = apply;
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(failure ?? tx.error ?? new Error("Unable to update member."));
    tx.onabort = () => reject(failure ?? tx.error ?? new Error("Member update was cancelled."));
  });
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
  fiscalYearId?: string,
): Promise<void> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(
    ["members", "memberFiscalYears", "fiscalYears", "contributions", "loans", "auditLogs"],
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
  const yearsRequest = tx.objectStore("fiscalYears").index("by-workspace").getAll(workspaceId);
  let ready = 0;
  const apply = () => {
    ready += 1;
    if (ready !== 5) return;
    const member = memberRequest.result as MemberRecord | undefined;
    if (!member || member.workspaceId !== workspaceId) {
      failure = new Error("Member was not found in this group.");
      tx.abort();
      return;
    }
    const activeYear = (yearsRequest.result as FiscalYearRecord[]).find(year => year.workspaceId === workspaceId && year.status === "active");
    const memberAssignments = (assignmentsRequest.result as MemberFiscalYearRecord[]).filter(row => row.workspaceId === workspaceId && row.memberId === memberId);
    const current = memberAssignments.find(row => row.fiscalYearId === activeYear?.id);
    if (!activeYear || (fiscalYearId && fiscalYearId !== activeYear.id) || !current || memberAssignments.some(row => row.fiscalYearId !== activeYear.id)) {
      failure = new Error("Only members exclusive to the active fiscal year can be deleted. Historical memberships must be preserved.");
      tx.abort();
      return;
    }
    if ((current.memberStatus ?? member.status) !== "inactive") {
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
  yearsRequest.onsuccess = apply;
  await done;
}
