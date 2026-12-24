import { financialTransaction } from "@/lib/db/financial-transaction";
import { getAllocatedHeadsAt } from "@/lib/db/head-allocations";
import { assertScheduledCollectionDate, collectionPeriodNumber, resolveCollectionSchedule } from "@/lib/db/collection-schedule";
import { contributionBalance, prepareContribution, validateContributionDates, sumMinor, safeMinor, financialPolicy } from "@/lib/db/financial-rules";
import {
  openDatabase,
  getRecord,
  type ContributionRecord,
  type FiscalYearRecord,
  type MemberFiscalYearRecord,
  type MemberRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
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
  // Indexed by fiscal year: avoid loading other years of this workspace.
  const contributionsRequest = tx
    .objectStore("contributions")
    .index("by-fiscal-year")
    .getAll(fiscalYearId);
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
  const perHeadMinor = financialPolicy({
    settings: settings.find((item) => item.workspaceId === workspaceId)?.settings ?? {},
  }).perHeadMinor;
  if (!Number.isSafeInteger(perHeadMinor) || perHeadMinor <= 0) {
    throw new Error(
      "Workspace contribution rate must be a positive whole number of minor currency units.",
    );
  }
  const yearAssignments = assignments.filter(item => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId);
  const byMember = new Map(yearAssignments.map(item => [item.memberId, item]));
  return {
    db,
    workspace,
    fiscalYear,
    perHeadMinor,
    members: members.filter(member => member.workspaceId === workspaceId && byMember.has(member.id))
      .map(member => ({ ...member, status: byMember.get(member.id)?.memberStatus ?? member.status }))
      .filter(member => fiscalYear.status !== "active" || member.status === "active"),
    assignments: yearAssignments,
    contributions: contributions.filter(
      (item) =>
        item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
    ),
  };
}

/** Active years use the live roster; historical years use their saved assignments. */
export async function getCollectionSummary(
  workspaceId: string,
  fiscalYearId: string,
  weekStart: string,
): Promise<WeeklyContributionSummary> {
  const context = await loadContext(workspaceId, fiscalYearId);
  assertScheduledCollectionDate(resolveCollectionSchedule(context.fiscalYear), weekStart);
  // Historical collection dates remain readable; the fiscal-year date restriction applies to new writes.
  const assignedMemberIds = new Set(
    context.assignments.map((item) => item.memberId),
  );
  if (context.fiscalYear.status === "active" && context.members.some((member) => !assignedMemberIds.has(member.id))) {
    throw new Error(
      "Assign all active members to this fiscal year before viewing contributions.",
    );
  }
  const memberMap = new Map(
    context.members.map((member) => [member.id, member]),
  );
  // Build period totals once, rather than scanning all payments for each member.
  const paidByMember = new Map<string, number>();
  for (const record of context.contributions) {
    if (record.weekStart !== weekStart ||
      !memberMap.has(record.memberId) || !assignedMemberIds.has(record.memberId)) continue;
    const amount = safeMinor(record.amountMinor, "Financial total");
    const previous = paidByMember.get(record.memberId) ?? 0;
    if (amount > Number.MAX_SAFE_INTEGER - previous) throw new Error("Financial total exceeds the supported centavo range.");
    paidByMember.set(record.memberId, previous + amount);
  }
  const members = context.assignments
    .filter((assignment) => memberMap.has(assignment.memberId))
    .map((assignment) => {
      const member = memberMap.get(assignment.memberId)!;
      const allocatedHeads = getAllocatedHeadsAt(assignment, weekStart);
      const dueMinor = safeMinor(allocatedHeads * context.perHeadMinor, "Contribution due");
      const paidMinor = paidByMember.get(member.id) ?? 0;
      return {
        memberId: member.id,
        memberName: member.name,
        allocatedHeads,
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
    totalDueMinor: sumMinor(members.map(item => item.dueMinor)),
    totalPaidMinor: sumMinor(members.map(item => item.paidMinor)),
    totalRemainingMinor: sumMinor(members.map(item => item.remainingMinor)),
    members,
  };
}

/** Scheduled dates are numbered even when no payments have been recorded. */
export async function getCollectionPeriodNumber(
  workspaceId: string,
  fiscalYearId: string,
  collectionDate: string,
): Promise<number> {
  if (!workspaceId.trim() || !fiscalYearId.trim()) throw new Error("Select a group and fiscal year first.");
  const year = await getRecord<FiscalYearRecord>("fiscalYears", fiscalYearId);
  if (!year || year.workspaceId !== workspaceId) throw new Error("Fiscal year was not found in this workspace.");
  const schedule = resolveCollectionSchedule(year);
  assertScheduledCollectionDate(schedule, collectionDate);
  const number = collectionPeriodNumber(year, schedule, collectionDate);
  if (number !== undefined) return number;
  // Legacy out-of-range records can still be read via summary/history.
  throw new Error("Collection date is outside the selected fiscal year.");
}

/** Backward-compatible names; all callers share the same schedule-aware engine. */
export const getWeeklyContributionSummary = getCollectionSummary;
export const getCollectionWeekNumber = getCollectionPeriodNumber;
export type CollectionSummary = WeeklyContributionSummary;
export type CollectionLine = WeeklyContributionLine;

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
    .index("by-fiscal-year")
    .getAll(fiscalYearId);
  const records = await getAll<ContributionRecord>(request);
  return records
    .filter(
      (item) =>
        item.workspaceId === workspaceId &&
        item.fiscalYearId === fiscalYearId,
    )
    .reduce<Record<string, number>>((totals, item) => {
      totals[item.memberId] = sumMinor([totals[item.memberId] ?? 0, item.amountMinor]);
      return totals;
    }, {});
}

/** Records a partial or full scheduled contribution and its audit event atomically. */
export async function recordContribution(workspaceId: string, fiscalYearId: string,
  input: RecordContributionInput): Promise<ContributionRecord> {
  return financialTransaction(workspaceId, fiscalYearId, "readwrite", (context, tx) => {
    const { record, audit } = prepareContribution(context, input, new Date().toISOString());
    tx.objectStore("contributions").add(record);
    tx.objectStore("auditLogs").add(audit);
    return record;
  });
}

/** Records each active member's unpaid balance. Reruns cannot duplicate a covered period. */
export async function generateCollectionContributions(workspaceId: string, fiscalYearId: string,
  weekStart: string, paidAt: string): Promise<{
    weekStart: string; membersUpdated: number; totalGeneratedMinor: number;
  }> {
  return financialTransaction(workspaceId, fiscalYearId, "readwrite", (context, tx) => {
    if (context.fiscalYear.status !== "active") {
      throw new Error("Bulk contributions can only be generated in the active fiscal year.");
    }
    validateContributionDates(context, weekStart, paidAt);
    const members = context.members.filter(member => member.status === "active" && context.assignments.some(row => row.memberId === member.id));
    if (members.some(member => !context.assignments.some(row => row.memberId === member.id))) {
      throw new Error("Assign all active members to this fiscal year before generating contributions.");
    }
    const generated: number[] = [];
    const timestamp = new Date().toISOString();
    for (const member of members) {
      const { remainingMinor } = contributionBalance(context, member.id, weekStart);
      if (remainingMinor === 0) continue;
      const { record, audit } = prepareContribution(context, {
        memberId: member.id, weekStart, paidAt, amountMinor: remainingMinor,
        reference: "Generated for all members",
        notes: "Generated by administrator for the unpaid collection balance.",
      }, timestamp);
      audit.action = "contribution.bulk_generated";
      tx.objectStore("contributions").add(record);
      tx.objectStore("auditLogs").add(audit);
      context.contributions.push(record);
      context.allContributions!.push(record);
      generated.push(record.amountMinor);
    }
    return { weekStart, membersUpdated: generated.length, totalGeneratedMinor: sumMinor(generated) };
  });
}

/** Existing callers remain compatible while UI labels are migrated. */
export const recordWeeklyContribution = recordContribution;
export const generateWeeklyContributions = generateCollectionContributions;
