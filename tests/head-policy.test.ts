import assert from "node:assert/strict";
import test from "node:test";
import { addMember, getRows } from "./helpers";
import {
  createDefaultGroupConfiguration,
  validateGroupConfiguration,
  type GroupConfiguration,
} from "@/lib/db/group-configuration";
import { createConfiguredWorkspace } from "@/lib/db/workspaces";
import {
  assignMemberToFiscalYear, closeFiscalYear, createFiscalYear,
} from "@/lib/db/fiscal-years";
import { updateMember } from "@/lib/db/members";
import {
  generateWeeklyContributions, getWeeklyContributionSummary, recordWeeklyContribution,
} from "@/lib/db/contributions";
import { createLoan } from "@/lib/db/loans";
import { localDateKey } from "@/lib/db/financial-rules";
import {
  getAllocatedHeadsAt, getHeadAllocationCapacity, getNextHeadChangeDate,
  getPendingHeadChange, planHeadAllocationChange,
} from "@/lib/db/head-allocations";
import {
  exportWorkspaceBackup, restoreWorkspaceBackup, validateWorkspaceBackup,
} from "@/lib/db/workspace-backup";
import {
  putRecord,
  type AuditLogRecord, type ContributionRecord, type FiscalYearRecord,
  type LoanRecord, type MemberFiscalYearRecord, type MemberRecord,
} from "@/lib/db/indexed-db";

function shiftDate(value: string, days: number): string {
  const date = new Date(value + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function currentWeek(): string {
  const today = localDateKey();
  return shiftDate(today, -new Date(today + "T00:00:00.000Z").getUTCDay());
}

async function headFixture(
  enabled: boolean | undefined = true,
  configure?: (configuration: GroupConfiguration) => void,
  endDate?: string,
) {
  const configuration = createDefaultGroupConfiguration();
  if (enabled === undefined) delete configuration.information.allowHeadChangesDuringActiveFiscalYear;
  else configuration.information.allowHeadChangesDuringActiveFiscalYear = enabled;
  configure?.(configuration);
  const workspace = await createConfiguredWorkspace({
    name: "Head policy " + crypto.randomUUID(), configuration,
  });
  const endsOn = endDate ?? shiftDate(currentWeek(), 83);
  const year = await createFiscalYear(workspace.id, {
    name: "Head policy FY", startsOn: shiftDate(currentWeek(), -28), endsOn,
    distributionOn: shiftDate(endsOn, 1),
  });
  return { workspace, year, configuration };
}

async function assignmentFor(workspaceId: string, memberId: string, fiscalYearId?: string) {
  const assignment = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspaceId))
    .find(row => row.memberId === memberId && (!fiscalYearId || row.fiscalYearId === fiscalYearId));
  assert(assignment, "Expected the member's fiscal-year assignment");
  return assignment;
}

test("the new policy defaults off and rejects non-boolean configured values", () => {
  const configuration = createDefaultGroupConfiguration();
  assert.equal(configuration.information.allowHeadChangesDuringActiveFiscalYear, false);
  const legacy = structuredClone(configuration);
  delete legacy.information.allowHeadChangesDuringActiveFiscalYear;
  assert.doesNotThrow(() => validateGroupConfiguration(legacy));
  const invalid = structuredClone(configuration);
  Object.assign(invalid.information, { allowHeadChangesDuringActiveFiscalYear: "true" });
  assert.throws(() => validateGroupConfiguration(invalid), /boolean|head|share/i);
});

test("default and absent legacy permissions lock both directions but permit initial registration", async () => {
  for (const permission of [false, undefined]) {
    const context = await headFixture(false, configuration => {
      if (permission === undefined) delete configuration.information.allowHeadChangesDuringActiveFiscalYear;
    });
    const member = await addMember(context, "Registered while active", "silver", 2);
    const before = await assignmentFor(context.workspace.id, member.id);
    const audits = await getRows<AuditLogRecord>("auditLogs", context.workspace.id);
    for (const heads of [1, 3]) {
      await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", heads), /locked|disabled|not allow/i);
    }
    await assert.rejects(updateMember(context.workspace.id, member.id, { heads: 3 }), /head|assignment/i);
    assert.deepEqual(await assignmentFor(context.workspace.id, member.id), before);
    assert.deepEqual(await getRows<AuditLogRecord>("auditLogs", context.workspace.id), audits);
    assert.equal((await getRows<MemberRecord>("members", context.workspace.id))[0].heads, 2);
  }
});

test("opted-in changes preserve earlier dues and financial snapshots while future writes use scheduled heads", async () => {
  const context = await headFixture(true, configuration => {
    configuration.contributions.amountPerHeadMinor = 100000;
  });
  const member = await addMember(context, "Prospective borrower", "silver", 1);
  const week = currentWeek();
  const nextWeek = shiftDate(week, 7);
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: week, paidAt: localDateKey(), amountMinor: 100000,
  });
  await createLoan(context.workspace.id, context.year.id, member.id, 50000, 1);
  const priorPayments = await getRows<ContributionRecord>("contributions", context.workspace.id);
  const priorLoans = await getRows<LoanRecord>("loans", context.workspace.id);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 2);
  const assignment = await assignmentFor(context.workspace.id, member.id);
  assert.deepEqual(assignment.headHistory, [
    { effectiveFrom: context.year.startsOn, allocatedHeads: 1 },
    { effectiveFrom: nextWeek, allocatedHeads: 2 },
  ]);
  assert.equal(assignment.allocatedHeads, 2);
  assert.equal(getAllocatedHeadsAt(assignment, week), 1);
  assert.equal(getAllocatedHeadsAt(assignment, nextWeek), 2);
  assert.deepEqual(getPendingHeadChange(assignment), { effectiveFrom: nextWeek, allocatedHeads: 2 });
  const current = await getWeeklyContributionSummary(context.workspace.id, context.year.id, week);
  assert.deepEqual(current.members.map(row => [row.allocatedHeads, row.dueMinor, row.paidMinor, row.remainingMinor]), [[1, 100000, 100000, 0]]);
  const future = await getWeeklyContributionSummary(context.workspace.id, context.year.id, nextWeek);
  assert.equal(future.members[0].dueMinor, 200000);
  assert.deepEqual(await getRows<ContributionRecord>("contributions", context.workspace.id), priorPayments);
  assert.deepEqual(await getRows<LoanRecord>("loans", context.workspace.id), priorLoans);
  assert.equal((await getRows<MemberRecord>("members", context.workspace.id))[0].heads, 1);
  const audit = (await getRows<AuditLogRecord>("auditLogs", context.workspace.id))
    .find(row => row.action === "member.assignment_updated" && row.entityId === member.id)!;
  assert.equal(audit.workspaceId, context.workspace.id);
  assert.equal(audit.fiscalYearId, context.year.id);
  assert.deepEqual(audit.details, {
    name: member.name, tier: "silver", allocatedHeads: 2,
    previousHeads: 1, currentHeads: 1, effectiveFrom: nextWeek,
  });

  // Both the direct writer and bulk top-up must use the same effective week.
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: nextWeek, paidAt: localDateKey(), amountMinor: 150000,
  });
  const topUp = await generateWeeklyContributions(context.workspace.id, context.year.id, nextWeek, localDateKey());
  assert.equal(topUp.totalGeneratedMinor, 50000);
  assert.equal((await generateWeeklyContributions(context.workspace.id, context.year.id, nextWeek, localDateKey())).membersUpdated, 0);
  assert.equal((await getWeeklyContributionSummary(context.workspace.id, context.year.id, week)).totalDueMinor, 100000);
});

test("repeated edits replace the pending target and returning to the current count cancels it", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Pending edit", "silver", 1);
  for (const target of [2, 3]) {
    await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", target);
  }
  const scheduled = await assignmentFor(context.workspace.id, member.id);
  assert.equal(scheduled.headHistory?.length, 2);
  assert.equal(getAllocatedHeadsAt(scheduled, currentWeek()), 1);
  assert.equal(getAllocatedHeadsAt(scheduled, shiftDate(currentWeek(), 7)), 3);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 1);
  const cancelled = await assignmentFor(context.workspace.id, member.id);
  assert.equal(getPendingHeadChange(cancelled), undefined);
  assert.equal(getAllocatedHeadsAt(cancelled, currentWeek()), 1);
  assert.equal(getAllocatedHeadsAt(cancelled, shiftDate(currentWeek(), 7)), 1);
});

test("new edits keep already-effective history and carry forward the end-of-year allocation", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Historical allocation", "silver", 1);
  const original = await assignmentFor(context.workspace.id, member.id);
  const saved: MemberFiscalYearRecord = {
    ...original, allocatedHeads: 2,
    headHistory: [
      { effectiveFrom: context.year.startsOn, allocatedHeads: 1 },
      { effectiveFrom: shiftDate(currentWeek(), -7), allocatedHeads: 2 },
    ],
  };
  await putRecord("memberFiscalYears", saved);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 3);
  const changed = await assignmentFor(context.workspace.id, member.id);
  assert.deepEqual(changed.headHistory?.slice(0, 2), saved.headHistory);
  assert.equal(getAllocatedHeadsAt(changed, context.year.startsOn), 1);
  assert.equal(getAllocatedHeadsAt(changed, currentWeek()), 2);
  assert.equal(getAllocatedHeadsAt(changed, shiftDate(currentWeek(), 7)), 3);
  await closeFiscalYear(context.workspace.id, context.year.id);
  const next = await createFiscalYear(context.workspace.id, {
    name: "Next FY", startsOn: shiftDate(context.year.endsOn, 1),
    endsOn: shiftDate(context.year.endsOn, 84), distributionOn: shiftDate(context.year.endsOn, 85),
  });
  const carried = await assignmentFor(context.workspace.id, member.id, next.id);
  assert.equal(carried.allocatedHeads, 3);
  assert.equal(carried.headHistory, undefined);
  assert.deepEqual(await assignmentFor(context.workspace.id, member.id, context.year.id), changed);
  assert.equal((await getRows<MemberRecord>("members", context.workspace.id))[0].heads, 1);
});

test("tier-only changes preserve history and still check current and pending tier caps", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Tier history", "silver", 2);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 3);
  const before = await assignmentFor(context.workspace.id, member.id);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "gold", 3);
  const changed = await assignmentFor(context.workspace.id, member.id);
  assert.equal(changed.tier, "gold");
  assert.deepEqual(changed.headHistory, before.headHistory);
  await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "bronze", 3), /maximum|limit/i);
  assert.deepEqual(await assignmentFor(context.workspace.id, member.id), changed);
  const decreasing = await addMember(context, "Tier decrease", "silver", 3);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, decreasing.id, "silver", 2);
  // The target fits Bronze, but three heads still apply until next Sunday.
  await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, decreasing.id, "bronze", 2), /maximum|limit/i);
});

test("pending decreases do not release current head capacity early", async () => {
  const context = await headFixture(true, configuration => {
    configuration.information.totalAvailableHeads = 3;
    configuration.information.maxMembers = 3;
  });
  const member = await addMember(context, "Decreasing", "silver", 2);
  await addMember(context, "Continuing");
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 1);
  const assignments = await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id);
  const members = await getRows<MemberRecord>("members", context.workspace.id);
  assert.deepEqual(getHeadAllocationCapacity(assignments, members, context.year), { current: 3, reserved: 0, allocated: 3 });
  assert.deepEqual(getHeadAllocationCapacity(assignments, members, context.year, shiftDate(currentWeek(), 7)), { current: 2, reserved: 0, allocated: 2 });
  await assert.rejects(addMember(context, "Too early"), /Total active allocated heads|capacity/i);
  assert.equal((await getRows<MemberRecord>("members", context.workspace.id)).length, 2);
});

test("pending increases reserve capacity and reactivation cannot overbook a later week", async () => {
  const context = await headFixture(true, configuration => {
    configuration.information.totalAvailableHeads = 3;
    configuration.information.maxMembers = 3;
  });
  const member = await addMember(context, "Increasing", "silver", 1);
  await addMember(context, "Continuing");
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 2);
  const saved = await assignmentFor(context.workspace.id, member.id);
  const assignments = await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id);
  const members = await getRows<MemberRecord>("members", context.workspace.id);
  assert.deepEqual(getHeadAllocationCapacity(assignments, members, context.year), { current: 2, reserved: 1, allocated: 3 });
  await assert.rejects(addMember(context, "Reserved heads"), /Total active allocated heads|capacity/i);
  await updateMember(context.workspace.id, member.id, { status: "inactive" });
  const replacement = await addMember(context, "Replacement");
  const inactive = await assignmentFor(context.workspace.id, member.id);
  assert.deepEqual(inactive, { ...saved, memberStatus: "inactive", updatedAt: inactive.updatedAt });
  assert.ok(inactive.updatedAt >= saved.updatedAt);
  // Current counts would fit at 3; the pending increase would make 4.
  await assert.rejects(updateMember(context.workspace.id, member.id, { status: "active" }), /Total active allocated heads|capacity/i);
  assert.deepEqual(await assignmentFor(context.workspace.id, member.id), inactive);
  await updateMember(context.workspace.id, replacement.id, { status: "inactive" });
  await updateMember(context.workspace.id, member.id, { status: "active" });
  const reactivated = await assignmentFor(context.workspace.id, member.id);
  assert.deepEqual(reactivated, { ...saved, memberStatus: "active", updatedAt: reactivated.updatedAt });
  assert.ok(reactivated.updatedAt >= inactive.updatedAt);
});

test("a same-Sunday decrease can fund another member's increase without freeing heads today", async () => {
  const context = await headFixture(true, configuration => {
    configuration.information.totalAvailableHeads = 3;
    configuration.information.maxMembers = 3;
  });
  const decreasing = await addMember(context, "Giving up one", "silver", 2);
  const increasing = await addMember(context, "Taking one", "silver", 1);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, decreasing.id, "silver", 1);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, increasing.id, "silver", 2);
  const assignments = await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id);
  const members = await getRows<MemberRecord>("members", context.workspace.id);
  assert.deepEqual(getHeadAllocationCapacity(assignments, members, context.year), { current: 3, reserved: 0, allocated: 3 });
  assert.equal(getAllocatedHeadsAt(await assignmentFor(context.workspace.id, decreasing.id), currentWeek()), 2);
  assert.equal(getAllocatedHeadsAt(await assignmentFor(context.workspace.id, increasing.id), currentWeek()), 1);
  assert.equal(getAllocatedHeadsAt(await assignmentFor(context.workspace.id, increasing.id), shiftDate(currentWeek(), 7)), 2);
  // Cancelling the decrease would overbook that Sunday and must roll back.
  await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, decreasing.id, "silver", 2), /Total active allocated heads|capacity/i);
  assert.deepEqual(await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id), assignments);
});

test("concurrent head increases cannot both reserve the final available head", async () => {
  const context = await headFixture(true, configuration => {
    configuration.information.totalAvailableHeads = 3;
    configuration.information.maxMembers = 3;
  });
  const first = await addMember(context, "First increase", "silver", 1);
  const second = await addMember(context, "Second increase", "silver", 1);
  const results = await Promise.allSettled([
    assignMemberToFiscalYear(context.workspace.id, context.year.id, first.id, "silver", 2),
    assignMemberToFiscalYear(context.workspace.id, context.year.id, second.id, "silver", 2),
  ]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  const failure = results.find(result => result.status === "rejected") as PromiseRejectedResult;
  assert.match(String(failure.reason), /Total active allocated heads|capacity/i);
  const assignments = await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id);
  const members = await getRows<MemberRecord>("members", context.workspace.id);
  assert.deepEqual(getHeadAllocationCapacity(assignments, members, context.year), { current: 2, reserved: 1, allocated: 3 });
  const updates = (await getRows<AuditLogRecord>("auditLogs", context.workspace.id)).filter(row => row.action === "member.assignment_updated");
  assert.equal(updates.length, 1);
});

test("future prepayments prevent a decrease below paid amounts without altering history", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Prepaid member", "silver", 2);
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: shiftDate(currentWeek(), 7), paidAt: localDateKey(), amountMinor: 10000,
  });
  const before = await exportWorkspaceBackup(context.workspace.id);
  await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 1), /paid|payment|contribution/i);
  const after = await exportWorkspaceBackup(context.workspace.id);
  assert.deepEqual(after.records, before.records);
});

test("profile-head writes cannot bypass the allocation path even when changes are enabled", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Profile guard", "silver", 1);
  await assert.rejects(updateMember(context.workspace.id, member.id, { heads: 2 }), /head|assignment/i);
  assert.equal((await getRows<MemberRecord>("members", context.workspace.id))[0].heads, 1);
  assert.equal((await assignmentFor(context.workspace.id, member.id)).allocatedHeads, 1);
});

test("head edits reject the final collection week and closed fiscal years", async () => {
  const context = await headFixture(true, undefined, shiftDate(currentWeek(), 6));
  const member = await addMember(context, "No remaining Sunday", "silver", 1);
  assert.equal(getNextHeadChangeDate(context.year), undefined);
  await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 2), /Sunday|week|end/i);
  await closeFiscalYear(context.workspace.id, context.year.id);
  await assert.rejects(assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 2), /active|closed/i);
  assert.equal((await assignmentFor(context.workspace.id, member.id)).headHistory, undefined);
});

test("date boundaries use the next Sunday, respect future FY starts, and preserve legacy fallback", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Boundary fixture", "silver", 1);
  const assignment = await assignmentFor(context.workspace.id, member.id);
  const year: FiscalYearRecord = { ...context.year, startsOn: "2030-12-01", endsOn: "2031-01-31" };
  assert.equal(getNextHeadChangeDate(year, "2030-12-28"), "2030-12-29");
  assert.equal(getNextHeadChangeDate(year, "2030-12-29"), "2031-01-05");
  assert.equal(getNextHeadChangeDate({ ...year, startsOn: "2031-01-05" }, "2030-12-29"), "2031-01-12");
  assert.equal(getNextHeadChangeDate({ ...year, startsOn: "2031-01-06" }, "2030-12-29"), "2031-01-12");
  assert.equal(getNextHeadChangeDate({ ...year, endsOn: "2030-12-29" }, "2030-12-29"), undefined);
  const planned = planHeadAllocationChange({ assignment, fiscalYear: year, requestedHeads: 2, today: "2030-12-29" });
  assert.equal(getAllocatedHeadsAt(planned, "2031-01-04"), 1);
  assert.equal(getAllocatedHeadsAt(planned, "2031-01-05"), 2);
  assert.equal(getAllocatedHeadsAt(assignment, "2031-01-05"), 1);

  const futureYear = { ...year, startsOn: "2031-01-05" };
  const futureDecrease = planHeadAllocationChange({
    assignment: { ...assignment, allocatedHeads: 2 }, fiscalYear: futureYear,
    requestedHeads: 1, today: "2030-12-29",
  });
  assert.deepEqual(futureDecrease.headHistory, [
    { effectiveFrom: "2031-01-05", allocatedHeads: 2 },
    { effectiveFrom: "2031-01-12", allocatedHeads: 1 },
  ]);
  assert.equal(getAllocatedHeadsAt(futureDecrease, "2030-12-29"), 2);
  assert.equal(getAllocatedHeadsAt(futureDecrease, "2031-01-05"), 2);
  assert.equal(getAllocatedHeadsAt(futureDecrease, "2031-01-12"), 1);
  assert.deepEqual(getHeadAllocationCapacity([futureDecrease], [member], futureYear, "2030-12-29"), {
    current: 2, reserved: 0, allocated: 2,
  });

  // Restored timelines or a clock moving back can expose several future entries.
  const multiplePending: MemberFiscalYearRecord = {
    ...assignment, allocatedHeads: 3,
    headHistory: [
      { effectiveFrom: year.startsOn, allocatedHeads: 1 },
      { effectiveFrom: "2030-12-29", allocatedHeads: 2 },
      { effectiveFrom: "2031-01-05", allocatedHeads: 3 },
    ],
  };
  assert.deepEqual(getPendingHeadChange(multiplePending, "2030-12-28"), {
    effectiveFrom: "2031-01-05", allocatedHeads: multiplePending.allocatedHeads,
  });
  assert.equal(getPendingHeadChange(multiplePending, "2031-01-05"), undefined);
  assert.equal(getPendingHeadChange({
    ...assignment, headHistory: [{ effectiveFrom: futureYear.startsOn, allocatedHeads: 1 }],
  }, "2030-12-29"), undefined);
});

test("backups preserve optional head histories and reject malformed timelines atomically", async () => {
  const context = await headFixture();
  const member = await addMember(context, "Backup timeline", "silver", 1);
  await assignMemberToFiscalYear(context.workspace.id, context.year.id, member.id, "silver", 2);
  const before = await exportWorkspaceBackup(context.workspace.id);
  assert.doesNotThrow(() => validateWorkspaceBackup(before));
  await restoreWorkspaceBackup(before);
  const restored = await exportWorkspaceBackup(context.workspace.id);
  assert.deepEqual(restored.records.memberFiscalYears, before.records.memberFiscalYears);

  const corruptions: Array<(row: MemberFiscalYearRecord) => void> = [
    row => { row.headHistory = []; },
    row => { row.headHistory![0].effectiveFrom = shiftDate(context.year.startsOn, 1); },
    row => { row.headHistory![1].effectiveFrom = shiftDate(currentWeek(), 8); },
    row => { row.headHistory![1].effectiveFrom = context.year.startsOn; },
    row => { row.headHistory![1].allocatedHeads = Number.MAX_SAFE_INTEGER + 1; },
    row => { row.headHistory![1].allocatedHeads = -1; },
    row => { row.allocatedHeads = 3; },
    row => { row.headHistory![1].effectiveFrom = shiftDate(context.year.endsOn, 1); },
  ];
  for (const corrupt of corruptions) {
    const candidate = structuredClone(before);
    corrupt(candidate.records.memberFiscalYears![0] as MemberFiscalYearRecord);
    await assert.rejects(restoreWorkspaceBackup(candidate), /head|history|allocation|Sunday|fiscal/i);
    assert.deepEqual((await exportWorkspaceBackup(context.workspace.id)).records, restored.records);
  }

  const legacy = structuredClone(before);
  delete (legacy.records.memberFiscalYears![0] as MemberFiscalYearRecord).headHistory;
  assert.doesNotThrow(() => validateWorkspaceBackup(legacy));
});
