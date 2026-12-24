import type {
  FiscalYearRecord,
  HeadAllocationHistoryEntry,
  MemberFiscalYearRecord,
  MemberRecord,
} from "@/lib/db/indexed-db";

type Allocation = Pick<MemberFiscalYearRecord, "allocatedHeads" | "headHistory">;
type FiscalYearDates = Pick<FiscalYearRecord, "startsOn" | "endsOn">;

// Keep these pure helpers independent of financial-rules, which also reads head history.
function localDateKey(date = new Date()): string {
  return [String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

function calendarDate(value: string): Date {
  const date = new Date(value + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value) {
    throw new Error("Head allocation dates must be valid dates in YYYY-MM-DD format.");
  }
  return date;
}

function wholeHeads(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("Allocated heads must be a whole number of zero or greater.");
  }
  return value;
}

/** Legacy assignments keep their saved count; dated assignments preserve earlier collection weeks. */
export function getAllocatedHeadsAt(assignment: Allocation, date: string): number {
  calendarDate(date);
  const history = assignment.headHistory;
  let heads = history?.[0]?.allocatedHeads ?? assignment.allocatedHeads;
  for (const entry of history ?? []) {
    if (entry.effectiveFrom > date) break;
    heads = entry.allocatedHeads;
  }
  return wholeHeads(heads);
}

/** The next Sunday after both today and FY start preserves the year's original baseline. */
export function getNextHeadChangeDate(
  fiscalYear: FiscalYearDates,
  today = localDateKey(),
): string | undefined {
  calendarDate(today);
  calendarDate(fiscalYear.startsOn);
  calendarDate(fiscalYear.endsOn);
  const date = calendarDate(today > fiscalYear.startsOn ? today : fiscalYear.startsOn);
  date.setUTCDate(date.getUTCDate() + 7 - date.getUTCDay());
  if (date.getUTCFullYear() > 9999) return undefined;
  const effectiveFrom = date.toISOString().slice(0, 10);
  return effectiveFrom <= fiscalYear.endsOn ? effectiveFrom : undefined;
}

/** The latest pending target matches the scalar used by controls, including restored timelines. */
export function getPendingHeadChange(
  assignment: Allocation,
  asOf = localDateKey(),
): HeadAllocationHistoryEntry | undefined {
  calendarDate(asOf);
  const history = assignment.headHistory ?? [];
  // Skip the baseline and pair the latest target's date with its count, even after clock rollback.
  for (let index = history.length - 1; index >= 1; index -= 1) {
    if (history[index].effectiveFrom > asOf) return { ...history[index] };
  }
  return undefined;
}

/** Peak live allocation reserves upcoming increases without releasing a pending decrease early. */
export function getHeadAllocationCapacity(
  assignments: readonly MemberFiscalYearRecord[],
  members: readonly MemberRecord[],
  fiscalYear: Pick<FiscalYearRecord, "id" | "workspaceId" | "endsOn">,
  asOf = localDateKey(),
): { current: number; reserved: number; allocated: number } {
  calendarDate(asOf);
  const activeIds = new Set(members
    .filter((member) => member.workspaceId === fiscalYear.workspaceId && (assignments.find(row => row.workspaceId === fiscalYear.workspaceId && row.fiscalYearId === fiscalYear.id && row.memberId === member.id)?.memberStatus ?? member.status) === "active")
    .map((member) => member.id));
  const activeAssignments = assignments.filter((assignment) =>
    assignment.workspaceId === fiscalYear.workspaceId && assignment.fiscalYearId === fiscalYear.id &&
    activeIds.has(assignment.memberId));
  const dates = new Set([asOf]);
  for (const assignment of activeAssignments) {
    for (const entry of assignment.headHistory ?? []) {
      if (entry.effectiveFrom > asOf && entry.effectiveFrom <= fiscalYear.endsOn) dates.add(entry.effectiveFrom);
    }
  }
  const totalAt = (date: string) => {
    let total = 0;
    for (const assignment of activeAssignments) {
      const heads = getAllocatedHeadsAt(assignment, date);
      if (heads > Number.MAX_SAFE_INTEGER - total) {
        throw new Error("The total allocated heads exceed the supported whole-number range.");
      }
      total += heads;
    }
    return total;
  };
  const current = totalAt(asOf);
  let allocated = current;
  for (const date of dates) allocated = Math.max(allocated, totalAt(date));
  return { current, reserved: allocated - current, allocated };
}

/** Plans a prospective change without mutating the saved assignment or its earlier history. */
export function planHeadAllocationChange({
  assignment,
  fiscalYear,
  requestedHeads,
  today = localDateKey(),
}: {
  assignment: MemberFiscalYearRecord;
  fiscalYear: FiscalYearRecord;
  requestedHeads: number;
  today?: string;
}): MemberFiscalYearRecord {
  wholeHeads(requestedHeads);
  if (assignment.workspaceId !== fiscalYear.workspaceId || assignment.fiscalYearId !== fiscalYear.id) {
    throw new Error("The member allocation does not belong to this fiscal year.");
  }
  if (requestedHeads === assignment.allocatedHeads) return { ...assignment };
  const effectiveFrom = getNextHeadChangeDate(fiscalYear, today);
  if (!effectiveFrom) {
    throw new Error("No Sunday collection week remains for a head change in this fiscal year. Use the next fiscal year.");
  }
  const savedHistory = assignment.headHistory ?? [{
    effectiveFrom: fiscalYear.startsOn,
    allocatedHeads: assignment.allocatedHeads,
  }];
  const headHistory = savedHistory
    .filter((entry) => entry.effectiveFrom < effectiveFrom)
    .map((entry) => ({ ...entry }));
  // The effective date is strictly after FY start, so the original baseline always remains.
  if (headHistory[headHistory.length - 1].allocatedHeads !== requestedHeads) {
    headHistory.push({ effectiveFrom, allocatedHeads: requestedHeads });
  }
  return { ...assignment, allocatedHeads: requestedHeads, headHistory };
}
