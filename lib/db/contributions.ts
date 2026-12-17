import { nextDailyReferenceId } from "@/lib/db/reference-ids";
import {
  openDatabase,
  type ContributionRecord,
  type FiscalYearRecord,
  type MemberFiscalYearRecord,
  type MemberRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
  type AuditLogRecord,
} from "@/lib/db/indexed-db";

export interface WeeklyContributionLine {
  memberId: string;
  memberName: string;
  allocatedHeads: number;
  dueMinor: number;
  paidMinor: number;
  remainingMinor: number;
}

export interface WeeklyContributionSummary {
  workspaceId: string;
  fiscalYearId: string;
  weekStart: string;
  currency: string;
  perHeadMinor: number;
  totalDueMinor: number;
  totalPaidMinor: number;
  totalRemainingMinor: number;
  members: WeeklyContributionLine[];
}

export interface RecordContributionInput {
  memberId: string;
  weekStart: string;
  amountMinor: number;
  paidAt: string;
  reference?: string;
  notes?: string;
}

function now(): string {
  return new Date().toISOString();
}
function id(): string {
  return crypto.randomUUID();
}

function validDate(value: string, label: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error(label + " must use YYYY-MM-DD.");
  const parsed = new Date(value + "T00:00:00.000Z");
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new Error(label + " must be a valid calendar date.");
  }
}
function validSunday(value: string): void {
  validDate(value, "Collection week");
  if (new Date(value + "T00:00:00.000Z").getUTCDay() !== 0) {
    throw new Error("Choose a Sunday collection week.");
  }
}
function validAmount(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(
      "Contribution amount must be a positive whole number of minor currency units.",
    );
  }
}
function transactionFailure(tx: IDBTransaction): Error {
  return tx.error ?? new Error("The local database transaction failed.");
}
function complete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(transactionFailure(tx));
    tx.onabort = () => reject(transactionFailure(tx));
  });
}
function getAll<T>(request: IDBRequest<T[]>): Promise<T[]> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Unable to read local records."));
  });
}

async function loadContext(workspaceId: string, fiscalYearId: string) {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(
    [
      "workspaces",
      "fiscalYears",
      "members",
      "memberFiscalYears",
      "tierSettings",
      "contributions",
      "workspaceSettings",
    ],
    "readonly",
  );
  const workspaceRequest = tx.objectStore("workspaces").get(workspaceId);
  const yearRequest = tx.objectStore("fiscalYears").get(fiscalYearId);
  const membersRequest = tx
    .objectStore("members")
    .index("by-workspace")
    .getAll(workspaceId);
  const assignmentsRequest = tx
    .objectStore("memberFiscalYears")
    .index("by-workspace")
    .getAll(workspaceId);
  const contributionsRequest = tx
    .objectStore("contributions")
    .index("by-workspace")
    .getAll(workspaceId);
  const settingsRequest = tx
    .objectStore("workspaceSettings")
    .index("by-workspace")
    .getAll(workspaceId);
  const [workspace, fiscalYear, members, assignments, contributions, settings] =
    await Promise.all([
      new Promise<WorkspaceRecord | undefined>((resolve, reject) => {
        workspaceRequest.onsuccess = () => resolve(workspaceRequest.result);
        workspaceRequest.onerror = () => reject(workspaceRequest.error);
      }),
      new Promise<FiscalYearRecord | undefined>((resolve, reject) => {
        yearRequest.onsuccess = () => resolve(yearRequest.result);
        yearRequest.onerror = () => reject(yearRequest.error);
      }),
      getAll<MemberRecord>(membersRequest),
      getAll<MemberFiscalYearRecord>(assignmentsRequest),
      getAll<ContributionRecord>(contributionsRequest),
      getAll<WorkspaceSettingsRecord>(settingsRequest),
    ]);
  if (!workspace || workspace.isArchived)
    throw new Error("Workspace was not found or is archived.");
  if (!fiscalYear || fiscalYear.workspaceId !== workspaceId)
    throw new Error("Fiscal year was not found in this workspace.");
  const perHeadMinor = Number(
    settings.find((item) => item.workspaceId === workspaceId)?.settings
      .weeklyContributionPerHeadMinor ?? 5000,
  );
  if (!Number.isSafeInteger(perHeadMinor) || perHeadMinor <= 0) {
    throw new Error(
      "Workspace weekly contribution rate must be a positive whole number of minor currency units.",
    );
  }
  return {
    db,
    workspace,
    fiscalYear,
    perHeadMinor,
    members: members.filter(
      (member) =>
        member.workspaceId === workspaceId && member.status === "active",
    ),
    assignments: assignments.filter(
      (item) =>
        item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
    ),
    contributions: contributions.filter(
      (item) =>
        item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
    ),
  };
}

/** Returns the due, paid, and remaining contribution for every active fiscal-year member. */
export async function getWeeklyContributionSummary(
  workspaceId: string,
  fiscalYearId: string,
  weekStart: string,
): Promise<WeeklyContributionSummary> {
  validSunday(weekStart);
  const context = await loadContext(workspaceId, fiscalYearId);
  // Fiscal-year ownership is explicit; collection dates may fall outside its configured range.
  const assignedMemberIds = new Set(
    context.assignments.map((item) => item.memberId),
  );
  if (context.members.some((member) => !assignedMemberIds.has(member.id))) {
    throw new Error(
      "Assign all active members to this fiscal year before viewing weekly contributions.",
    );
  }
  const memberMap = new Map(
    context.members.map((member) => [member.id, member]),
  );
  const members = context.assignments
    .filter((assignment) => memberMap.has(assignment.memberId))
    .map((assignment) => {
      const member = memberMap.get(assignment.memberId)!;
      const dueMinor = assignment.allocatedHeads * context.perHeadMinor;
      const paidMinor = context.contributions
        .filter(
          (record) =>
            record.memberId === member.id && record.weekStart === weekStart,
        )
        .reduce((sum, record) => sum + record.amountMinor, 0);
      return {
        memberId: member.id,
        memberName: member.name,
        allocatedHeads: assignment.allocatedHeads,
        dueMinor,
        paidMinor,
        remainingMinor: Math.max(dueMinor - paidMinor, 0),
      };
    })
    .sort((a, b) => a.memberName.localeCompare(b.memberName));
  return {
    workspaceId,
    fiscalYearId,
    weekStart,
    currency: context.workspace.currency,
    perHeadMinor: context.perHeadMinor,
    totalDueMinor: members.reduce((sum, item) => sum + item.dueMinor, 0),
    totalPaidMinor: members.reduce((sum, item) => sum + item.paidMinor, 0),
    totalRemainingMinor: members.reduce(
      (sum, item) => sum + item.remainingMinor,
      0,
    ),
    members,
  };
}

/** Returns the ordinal of a collection week based on distinct weeks actually present in this fiscal year's ledger. */
export async function getCollectionWeekNumber(
  workspaceId: string,
  fiscalYearId: string,
  weekStart: string,
): Promise<number> {
  validSunday(weekStart);
  if (!workspaceId.trim() || !fiscalYearId.trim()) return 1;
  const db = await openDatabase();
  const tx = db.transaction("contributions", "readonly");
  const request = tx.objectStore("contributions").index("by-workspace").getAll(workspaceId);
  const records = await getAll<ContributionRecord>(request);
  const weeks = Array.from(new Set(
    records
      .filter((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId)
      .map((item) => item.weekStart)
      .filter((value) => value <= weekStart),
  )).sort();
  if (!weeks.includes(weekStart)) weeks.push(weekStart);
  weeks.sort();
  return weeks.indexOf(weekStart) + 1;
}

export interface ContributionHistoryQuery {
  memberId?: string;
  fiscalYearId?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

/** Returns newest-first contribution records with workspace-scoped filters and pagination. */
export async function getContributionHistory(
  workspaceId: string,
  query: ContributionHistoryQuery = {},
): Promise<{
  items: ContributionRecord[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const limit = query.limit ?? 50;
  const offset = query.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200)
    throw new Error("Contribution page size must be between 1 and 200.");
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw new Error("Contribution offset must be zero or greater.");
  if (query.from) validDate(query.from, "Start date");
  if (query.to) validDate(query.to, "End date");
  if (query.from && query.to && query.from > query.to)
    throw new Error("Start date cannot be after end date.");
  const db = await openDatabase();
  const tx = db.transaction("contributions", "readonly");
  const request = tx
    .objectStore("contributions")
    .index("by-workspace")
    .getAll(workspaceId);
  const records = await getAll<ContributionRecord>(request);
  const filtered = records
    .filter((item) => item.workspaceId === workspaceId)
    .filter((item) => !query.memberId || item.memberId === query.memberId)
    .filter(
      (item) => !query.fiscalYearId || item.fiscalYearId === query.fiscalYearId,
    )
    .filter((item) => !query.from || item.paidAt >= query.from)
    .filter((item) => !query.to || item.paidAt <= query.to)
    .sort(
      (a, b) =>
        b.paidAt.localeCompare(a.paidAt) ||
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

/** Returns lifetime contribution totals per member for one fiscal year. */
export async function getFiscalYearContributionTotals(
  workspaceId: string,
  fiscalYearId: string,
): Promise<Record<string, number>> {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  if (!fiscalYearId.trim()) throw new Error("Select a fiscal year first.");
  const db = await openDatabase();
  const tx = db.transaction("contributions", "readonly");
  const request = tx
    .objectStore("contributions")
    .index("by-workspace")
    .getAll(workspaceId);
  const records = await getAll<ContributionRecord>(request);
  return records
    .filter(
      (item) =>
        item.workspaceId === workspaceId &&
        item.fiscalYearId === fiscalYearId,
    )
    .reduce<Record<string, number>>((totals, item) => {
      totals[item.memberId] = (totals[item.memberId] ?? 0) + item.amountMinor;
      return totals;
    }, {});
}

/** Records a partial or full weekly contribution and its audit event atomically. */
export async function recordWeeklyContribution(
  workspaceId: string,
  fiscalYearId: string,
  input: RecordContributionInput,
): Promise<ContributionRecord> {
  validSunday(input.weekStart);
  validDate(input.paidAt, "Payment date");
  validAmount(input.amountMinor);
  if (input.paidAt > new Date().toISOString().slice(0, 10))
    throw new Error("Payment date cannot be in the future.");
  const context = await loadContext(workspaceId, fiscalYearId);
  if (context.fiscalYear.status !== "active")
    throw new Error(
      "Contributions can only be recorded in the active fiscal year.",
    );
  const member = context.members.find((item) => item.id === input.memberId);
  if (!member)
    throw new Error("Active member was not found in this workspace.");
  const assignment = context.assignments.find(
    (item) => item.memberId === input.memberId,
  );
  if (!assignment)
    throw new Error("Member has no allocation in this fiscal year.");
  // The selected fiscalYearId owns this record regardless of its collection date.
  const due = assignment.allocatedHeads * context.perHeadMinor;
  const timestamp = now();
  const contribution: ContributionRecord = {
    id: id(),
    workspaceId,
    fiscalYearId,
    memberId: member.id,
    weekStart: input.weekStart,
    amountMinor: input.amountMinor,
    currency: context.workspace.currency,
    paidAt: input.paidAt,
    ...(input.reference?.trim()
      ? { reference: input.reference.trim().slice(0, 160) }
      : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 500) } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const audit: AuditLogRecord = {
    id: id(),
    workspaceId,
    fiscalYearId,
    action: "contribution.recorded",
    entityType: "contribution",
    entityId: contribution.id,
    details: {
      memberId: member.id,
      memberName: member.name,
      weekStart: input.weekStart,
      amountMinor: input.amountMinor,
      currency: context.workspace.currency,
      reference: contribution.reference ?? null,
      referenceId: contribution.referenceId ?? null,
    },
    occurredAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const tx = context.db.transaction(
    ["contributions", "auditLogs"],
    "readwrite",
  );
  const done = complete(tx);
  const request = tx
    .objectStore("contributions")
    .index("by-workspace")
    .getAll(workspaceId);
  request.onsuccess = () => {
    const contributionRecords = request.result as ContributionRecord[];
    contribution.referenceId = nextDailyReferenceId(
      "CP",
      input.paidAt,
      contributionRecords,
    );
    audit.details.referenceId = contribution.referenceId;
    const paid = contributionRecords
      .filter(
        (item) =>
          item.workspaceId === workspaceId &&
          item.fiscalYearId === fiscalYearId &&
          item.memberId === input.memberId &&
          item.weekStart === input.weekStart,
      )
      .reduce((sum, item) => sum + item.amountMinor, 0);
    if (input.amountMinor > Math.max(due - paid, 0)) {
      tx.abort();
      return;
    }
    tx.objectStore("contributions").add(contribution);
    tx.objectStore("auditLogs").add(audit);
  };
  request.onerror = () => tx.abort();
  try {
    await done;
  } catch (error) {
    if (tx.error?.name === "AbortError") {
      throw new Error(
        "Amount exceeds the remaining weekly contribution. Refresh the weekly summary and try again.",
      );
    }
    throw error;
  }
  return contribution;
}

/** Generates only the unpaid balance for each assigned member; reruns do not duplicate a covered week. */
export async function generateWeeklyContributions(
  workspaceId: string,
  fiscalYearId: string,
  weekStart: string,
  paidAt: string,
): Promise<{
  weekStart: string;
  membersUpdated: number;
  totalGeneratedMinor: number;
}> {
  validSunday(weekStart);
  validDate(paidAt, "Payment date");
  if (paidAt > new Date().toISOString().slice(0, 10))
    throw new Error("Payment date cannot be in the future.");
  const context = await loadContext(workspaceId, fiscalYearId);
  if (context.fiscalYear.status !== "active")
    throw new Error(
      "Bulk contributions can only be generated in the active fiscal year.",
    );
  // The selected fiscalYearId owns generated records regardless of collection date.
  const members = new Map(context.members.map((member) => [member.id, member]));
  const assignedMemberIds = new Set(
    context.assignments.map((item) => item.memberId),
  );
  if (context.members.some((member) => !assignedMemberIds.has(member.id))) {
    throw new Error(
      "Assign all active members to this fiscal year before generating weekly contributions.",
    );
  }
  const timestamp = now();
  const tx = context.db.transaction(
    ["contributions", "auditLogs"],
    "readwrite",
  );
  const done = complete(tx);
  const request = tx
    .objectStore("contributions")
    .index("by-workspace")
    .getAll(workspaceId);
  let membersUpdated = 0;
  let totalGeneratedMinor = 0;
  request.onsuccess = () => {
    const current = request.result.filter(
      (item) =>
        item.workspaceId === workspaceId &&
        item.fiscalYearId === fiscalYearId &&
        item.weekStart === weekStart,
    );
    const contributionRecords = request.result as ContributionRecord[];
    for (const assignment of context.assignments) {
      const member = members.get(assignment.memberId);
      if (!member || assignment.allocatedHeads <= 0) continue;
      const due = assignment.allocatedHeads * context.perHeadMinor;
      const paid = current
        .filter((item) => item.memberId === member.id)
        .reduce((sum, item) => sum + item.amountMinor, 0);
      const remaining = Math.max(due - paid, 0);
      if (remaining === 0) continue;
      const record: ContributionRecord = {
        id: id(),
        referenceId: nextDailyReferenceId("CP", paidAt, contributionRecords),
        workspaceId,
        fiscalYearId,
        memberId: member.id,
        weekStart,
        amountMinor: remaining,
        currency: context.workspace.currency,
        paidAt,
        reference: "Generated for all members",
        notes: "Generated by administrator for the unpaid weekly balance.",
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const audit: AuditLogRecord = {
        id: id(),
        workspaceId,
        fiscalYearId,
        action: "contribution.bulk_generated",
        entityType: "contribution",
        entityId: record.id,
        details: {
          memberId: member.id,
          memberName: member.name,
          weekStart,
          amountMinor: remaining,
          currency: context.workspace.currency,
          referenceId: record.referenceId ?? null,
        },
        occurredAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      tx.objectStore("contributions").add(record);
      contributionRecords.push(record);
      tx.objectStore("auditLogs").add(audit);
      membersUpdated += 1;
      totalGeneratedMinor += remaining;
    }
  };
  request.onerror = () => tx.abort();
  await done;
  return { weekStart, membersUpdated, totalGeneratedMinor };
}
