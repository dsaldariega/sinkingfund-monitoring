import assert from "node:assert/strict";
import test from "node:test";
import { fixture, addMember, getRows } from "./helpers";
import { recordWeeklyContribution } from "@/lib/db/contributions";
import { createLoan, recordLoanRepayment, getTreasurySnapshot } from "@/lib/db/loans";
import { closeFiscalYear, deleteFiscalYear } from "@/lib/db/fiscal-years";
import { updateMember } from "@/lib/db/members";
import { putRecord, type ContributionRecord, type AuditLogRecord, type LoanRecord, type LoanRepaymentRecord, type MemberFiscalYearRecord, type SinkingFundDistributionRecord } from "@/lib/db/indexed-db";
import { exportWorkspaceBackup, restoreWorkspaceBackup, validateWorkspaceBackup, type WorkspaceBackup } from "@/lib/db/workspace-backup";
import { allocateContributionWeightedInterest, getSinkingFundDistributionPreview, recordMemberSinkingFundDistribution } from "@/lib/db/distributions";

async function fundedGroup() {
  const context = await fixture((configuration) => { configuration.contributions.amountPerHeadMinor = 100000; });
  const first = await addMember(context, "Ana", "bronze", 1);
  const second = await addMember(context, "Ben", "bronze", 2);
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: first.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 100000,
  });
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: second.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 200000,
  });
  return { ...context, first, second };
}

async function settledGroup() {
  const context = await fundedGroup();
  const loan = await createLoan(context.workspace.id, context.year.id, context.first.id, 50000, 1);
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, loan.totalDueMinor, new Date().toISOString().slice(0, 10));
  await closeFiscalYear(context.workspace.id, context.year.id);
  return { ...context, loan };
}

function snapshotRecords(snapshot: WorkspaceBackup) {
  return { workspace: snapshot.workspace, records: snapshot.records };
}

test("backup round trip replaces one complete group, preserves financial snapshots and appends one audit", async () => {
  const context = await settledGroup();
  const before = await exportWorkspaceBackup(context.workspace.id);
  assert.deepEqual(validateWorkspaceBackup(before), before);
  const foreign = await fundedGroup();
  const foreignBefore = await exportWorkspaceBackup(foreign.workspace.id);
  await putRecord("contributions", {
    ...(before.records.contributions![0] as ContributionRecord), id: crypto.randomUUID(), referenceId: undefined,
  });
  await restoreWorkspaceBackup(before);
  const after = await exportWorkspaceBackup(context.workspace.id);
  for (const [name, records] of Object.entries(before.records)) {
    if (name !== "auditLogs") assert.deepEqual(after.records[name as keyof WorkspaceBackup["records"]], records, name);
  }
  assert.equal(after.records.auditLogs!.length, before.records.auditLogs!.length + 1);
  assert.equal((after.records.auditLogs as AuditLogRecord[]).filter((row) => row.action === "workspace.restored").length, 1);
  assert.deepEqual(snapshotRecords(await exportWorkspaceBackup(foreign.workspace.id)), snapshotRecords(foreignBefore));
});

test("backup validation rejects missing sections, duplicate IDs, unsafe money and dangling finance links before any writes", async () => {
  const context = await settledGroup();
  const original = await exportWorkspaceBackup(context.workspace.id);
  const missing = structuredClone(original);
  delete missing.records.members;
  assert.throws(() => validateWorkspaceBackup(missing), /Missing or invalid members/);
  const duplicate = structuredClone(original);
  duplicate.records.contributions!.push(structuredClone(duplicate.records.contributions![0]));
  assert.throws(() => validateWorkspaceBackup(duplicate), /Duplicate contributions ID/);
  const badAmount = structuredClone(original);
  (badAmount.records.contributions![0] as ContributionRecord).amountMinor = Number.MAX_SAFE_INTEGER + 1;
  assert.throws(() => validateWorkspaceBackup(badAmount), /safe whole number/);
  const badLoan = structuredClone(original);
  (badLoan.records.loans![0] as LoanRecord).totalDueMinor += 1;
  assert.throws(() => validateWorkspaceBackup(badLoan), /saved principal and interest/);
  const badRepayment = structuredClone(original);
  (badRepayment.records.loanRepayments![0] as LoanRepaymentRecord).memberId = context.second.id;
  assert.throws(() => validateWorkspaceBackup(badRepayment), /repayment does not match/);
  const foreignOwner = structuredClone(original);
  (foreignOwner.records.members![0] as { workspaceId: string }).workspaceId = "another-group";
  await assert.rejects(restoreWorkspaceBackup(foreignOwner), /another group/);
  assert.deepEqual(snapshotRecords(await exportWorkspaceBackup(context.workspace.id)), snapshotRecords(original));
});

test("global primary-key collision cannot overwrite another group or partially replace the target", async () => {
  const target = await fundedGroup();
  const foreign = await fundedGroup();
  const targetBefore = await exportWorkspaceBackup(target.workspace.id);
  const foreignBefore = await exportWorkspaceBackup(foreign.workspace.id);
  const injected = structuredClone(targetBefore);
  (injected.records.contributions![0] as ContributionRecord).id = (foreignBefore.records.contributions![0] as ContributionRecord).id;
  await assert.rejects(restoreWorkspaceBackup(injected), /ID already owned by another group/);
  assert.deepEqual(snapshotRecords(await exportWorkspaceBackup(target.workspace.id)), snapshotRecords(targetBefore));
  assert.deepEqual(snapshotRecords(await exportWorkspaceBackup(foreign.workspace.id)), snapshotRecords(foreignBefore));
});

test("restore rolls back every queued deletion and insert when an IndexedDB write fails", async (t) => {
  const context = await fundedGroup();
  const backup = await exportWorkspaceBackup(context.workspace.id);
  const extra = await addMember(context, "Keep on failure");
  const before = await exportWorkspaceBackup(context.workspace.id);
  const existingAuditId = (backup.records.auditLogs![0] as AuditLogRecord).id;
  t.mock.method(crypto, "randomUUID", () => existingAuditId);
  await assert.rejects(restoreWorkspaceBackup(backup));
  t.mock.restoreAll();
  const after = await exportWorkspaceBackup(context.workspace.id);
  assert.deepEqual(snapshotRecords(after), snapshotRecords(before));
  assert(after.records.members!.some((row) => (row as { id: string }).id === extra.id));
});

test("restore preserves the current real/sample classification even when a backup claims otherwise", async () => {
  const context = await fundedGroup();
  const backup = await exportWorkspaceBackup(context.workspace.id);
  backup.workspace.isSample = true;
  assert.notEqual((await restoreWorkspaceBackup(backup)).isSample, true);
  await putRecord("workspaces", { ...context.workspace, isSample: true });
  backup.workspace.isSample = false;
  assert.equal((await restoreWorkspaceBackup(backup)).isSample, true);
});

test("legacy backup without distributions restores only when it cannot erase payout history", async () => {
  const context = await settledGroup();
  const legacy = await exportWorkspaceBackup(context.workspace.id);
  delete legacy.records.distributions;
  await restoreWorkspaceBackup(legacy);
  await recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id);
  const before = await exportWorkspaceBackup(context.workspace.id);
  await assert.rejects(restoreWorkspaceBackup(legacy), /legacy backup has no distribution section/);
  assert.deepEqual(snapshotRecords(await exportWorkspaceBackup(context.workspace.id)), snapshotRecords(before));
});

test("historical dates, caps, references, small repayments and deleted audit links remain restorable", async () => {
  const context = await settledGroup();
  const backup = await exportWorkspaceBackup(context.workspace.id);
  const oldContribution = backup.records.contributions![0] as ContributionRecord;
  oldContribution.weekStart = "2019-12-29";
  oldContribution.paidAt = "2019-12-29";
  delete oldContribution.referenceId;
  (backup.records.memberFiscalYears![0] as MemberFiscalYearRecord).allocatedHeads = 10;
  const loan = backup.records.loans![0] as LoanRecord;
  loan.status = "active";
  delete loan.referenceId;
  (backup.records.loanRepayments![0] as LoanRepaymentRecord).amountMinor = 1;
  (backup.records.auditLogs![0] as AuditLogRecord).fiscalYearId = "historically-deleted-fy";
  await restoreWorkspaceBackup(backup);
  const after = await exportWorkspaceBackup(context.workspace.id);
  assert.deepEqual(after.records.contributions, backup.records.contributions);
  assert.deepEqual(after.records.memberFiscalYears, backup.records.memberFiscalYears);
  assert.deepEqual(after.records.loans, backup.records.loans);
  assert.deepEqual(after.records.loanRepayments, backup.records.loanRepayments);
});

test("weighted interest allocation reconciles centavos exactly, including large products and tied remainders", () => {
  assert.deepEqual([...allocateContributionWeightedInterest(7, [
    { memberId: "a", weight: 1 }, { memberId: "b", weight: 2 }, { memberId: "c", weight: 3 },
  ])].sort(), [["a", 1], ["b", 2], ["c", 4]]);
  assert.deepEqual([...allocateContributionWeightedInterest(1, [
    { memberId: "c", weight: 1 }, { memberId: "b", weight: 1 }, { memberId: "a", weight: 1 },
  ])].sort(), [["a", 1], ["b", 0], ["c", 0]]);
  const large = allocateContributionWeightedInterest(Number.MAX_SAFE_INTEGER, [
    { memberId: "a", weight: 4503599627370495 }, { memberId: "b", weight: 4503599627370496 },
  ]);
  assert.equal(large.get("a"), 4503599627370495);
  assert.equal(large.get("b"), 4503599627370496);
});

test("inactive contributors retain their distribution, duplicate payout attempts serialize, and cash reaches zero", async () => {
  const context = await fundedGroup();
  const loan = await createLoan(context.workspace.id, context.year.id, context.first.id, 50000, 1);
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, loan.totalDueMinor, new Date().toISOString().slice(0, 10));
  await updateMember(context.workspace.id, context.first.id, { status: "inactive" });
  await closeFiscalYear(context.workspace.id, context.year.id);
  const preview = await getSinkingFundDistributionPreview(context.workspace.id, context.year.id);
  assert.equal(preview.eligibleToDistribute, true);
  assert.equal(preview.totalDistributionMinor, 302500);
  const firstLine = preview.lines.find((line) => line.memberId === context.first.id)!;
  const secondLine = preview.lines.find((line) => line.memberId === context.second.id)!;
  assert.equal(firstLine.earningsShareMinor, 833);
  assert.equal(secondLine.earningsShareMinor, 1667);
  const results = await Promise.allSettled([
    recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id),
    recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
  assert.match(String(rejected.reason), /already been recorded/);
  assert.equal((await getRows("distributions", context.workspace.id)).length, 1);
  assert.equal((await getTreasurySnapshot(context.workspace.id, context.year.id)).availableFundMinor, 201667);
  await recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.second.id);
  assert.equal((await getTreasurySnapshot(context.workspace.id, context.year.id)).availableFundMinor, 0);
  assert.equal((await getSinkingFundDistributionPreview(context.workspace.id, context.year.id)).alreadyDistributed, true);
  const completedBackup = await exportWorkspaceBackup(context.workspace.id);
  assert.doesNotThrow(() => validateWorkspaceBackup(completedBackup));
});

test("distribution gates active FY, unsettled loans, missing or invalid dates and future schedules", async () => {
  const context = await fundedGroup();
  assert.equal((await getSinkingFundDistributionPreview(context.workspace.id, context.year.id)).eligibleToDistribute, false);
  await assert.rejects(recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id), /Close this fiscal year/);
  const loan = await createLoan(context.workspace.id, context.year.id, context.first.id, 50000, 1);
  await putRecord("fiscalYears", { ...context.year, status: "closed" });
  await assert.rejects(recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id), /Settle all loans/);
  await putRecord("loans", { ...loan, status: "cancelled" });
  await putRecord("fiscalYears", { ...context.year, status: "closed", distributionOn: undefined });
  await assert.rejects(recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id), /Set a Sinking Fund Distribution Date/);
  await putRecord("fiscalYears", { ...context.year, status: "closed", distributionOn: "2020-01-05" });
  await assert.rejects(recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id), /before the fiscal year end/);
  await putRecord("fiscalYears", { ...context.year, status: "closed", distributionOn: "2099-01-04" });
  await assert.rejects(recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id), /scheduled distribution date/);
  await putRecord("fiscalYears", { ...context.year, status: "closed", endsOn: "2099-01-03", distributionOn: "2099-01-04" });
  await assert.rejects(recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id), /fiscal year end date/);
  assert.equal((await getRows("distributions", context.workspace.id)).length, 0);
});

test("payout snapshots are validated, and FY deletion cannot race an orphan payout into existence", async () => {
  const context = await settledGroup();
  await recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.first.id);
  const backup = await exportWorkspaceBackup(context.workspace.id);
  assert.doesNotThrow(() => validateWorkspaceBackup(backup));
  const changed = structuredClone(backup);
  const payout = changed.records.distributions![0] as SinkingFundDistributionRecord;
  payout.earningsShareMinor += 1;
  payout.totalMinor += 1;
  assert.throws(() => validateWorkspaceBackup(changed), /snapshot does not match/);
  const results = await Promise.allSettled([
    deleteFiscalYear(context.workspace.id, context.year.id),
    recordMemberSinkingFundDistribution(context.workspace.id, context.year.id, context.second.id),
  ]);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  assert.equal((await getRows("distributions", context.workspace.id)).length, 0);
  assert.equal((await getRows("fiscalYears", context.workspace.id)).length, 0);
  const deletedYearBackup = await exportWorkspaceBackup(context.workspace.id);
  assert.doesNotThrow(() => validateWorkspaceBackup(deletedYearBackup));
});
