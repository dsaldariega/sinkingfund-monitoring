import assert from "node:assert/strict";
import test from "node:test";
import "./helpers";
import {
  buildSampleWorkspaceRecords, clearSampleWorkspaces, createSampleWorkspace,
  resetSampleWorkspace, type SampleWorkspaceScenario,
} from "@/lib/db/sample-workspace";
import {
  getAllRecords, getRecord, putRecord, STORE_NAMES,
  type AuditLogRecord, type ContributionRecord, type FiscalYearRecord,
  type LoanRecord, type LoanRepaymentRecord, type MemberFiscalYearRecord,
  type MemberRecord, type WorkspaceRecord,
} from "@/lib/db/indexed-db";
import {
  exportWorkspaceBackup, restoreWorkspaceBackup, validateWorkspaceBackup,
  type WorkspaceBackup,
} from "@/lib/db/workspace-backup";
import {
  generateWeeklyContributions, getWeeklyContributionSummary, recordWeeklyContribution,
} from "@/lib/db/contributions";
import {
  checkLoanEligibility, createLoan, getLoanRepaymentHistory,
  getTreasurySnapshot, recordLoanRepayment,
} from "@/lib/db/loans";
import { closeFiscalYear } from "@/lib/db/fiscal-years";
import {
  getSinkingFundDistributionPreview, recordMemberSinkingFundDistribution,
} from "@/lib/db/distributions";
import { createConfiguredWorkspace } from "@/lib/db/workspaces";

function records<T>(backup: WorkspaceBackup, name: keyof WorkspaceBackup["records"]): T[] {
  return backup.records[name] as T[];
}

test("both demo calendars stay valid across year boundaries and leap years", () => {
  for (const date of ["2024-01-01T12:00:00.000Z", "2024-02-29T12:00:00.000Z", "2030-12-31T12:00:00.000Z"]) {
    for (const scenario of ["active-treasury", "year-end-ready"] as SampleWorkspaceScenario[]) {
      const backup = buildSampleWorkspaceRecords(scenario, [], new Date(date));
      assert.doesNotThrow(() => validateWorkspaceBackup(backup));
      const year = records<FiscalYearRecord>(backup, "fiscalYears")[0];
      const contributions = records<ContributionRecord>(backup, "contributions");
      const expectedEnd = new Date(year.startsOn + "T00:00:00.000Z");
      expectedEnd.setUTCFullYear(expectedEnd.getUTCFullYear() + 1);
      expectedEnd.setUTCDate(expectedEnd.getUTCDate() - 1);
      assert.equal(year.endsOn, expectedEnd.toISOString().slice(0, 10));
      assert.ok(year.distributionOn! >= year.endsOn);
      assert.equal(new Set(contributions.map((item) => item.weekStart)).size, 30);
      assert.ok(contributions.every((item) => item.weekStart >= year.startsOn && item.weekStart <= year.endsOn));
      assert.ok(contributions.every((item) => item.paidAt >= year.startsOn && item.paidAt <= year.endsOn));
      assert.ok(contributions.every((item) => new Date(item.weekStart + "T00:00:00Z").getUTCDay() === 0));
      assert.ok(records<AuditLogRecord>(backup, "auditLogs").every((item) => item.occurredAt <= date));
      if (scenario === "year-end-ready") {
        assert.equal(year.status, "closed");
        assert.ok(year.distributionOn! < date.slice(0, 10));
        assert.ok(records<LoanRecord>(backup, "loans").every((loan) => loan.status === "paid"));
        assert.equal(backup.records.distributions!.length, 0);
      } else {
        assert.equal(year.status, "active");
        assert.ok(year.startsOn <= date.slice(0, 10) && year.endsOn >= date.slice(0, 10));
      }
    }
  }
});

test("seeded allocations, references, snapshots, repayments and audit chronology satisfy real invariants", () => {
  const backup = buildSampleWorkspaceRecords("active-treasury");
  const members = records<MemberRecord>(backup, "members");
  const assignments = records<MemberFiscalYearRecord>(backup, "memberFiscalYears");
  const contributions = records<ContributionRecord>(backup, "contributions");
  const loans = records<LoanRecord>(backup, "loans");
  const repayments = records<LoanRepaymentRecord>(backup, "loanRepayments");
  const audits = records<AuditLogRecord>(backup, "auditLogs");
  assert.equal(members.length, 120);
  assert.equal(new Set(members.map((member) => member.name)).size, 120);
  assert.equal(loans.length, 75);
  assert.equal(loans.filter((loan) => loan.status === "paid").length, 19);
  assert.equal(loans.filter((loan) => loan.status === "active").length, 56);
  assert.ok(assignments.reduce((sum, item) => sum + item.allocatedHeads, 0) < 250);
  assert.ok(assignments.every((item) => item.allocatedHeads <= (item.tier === "bronze" ? 2 : 3)));
  for (const [rows, prefix] of [[contributions, "CP"], [loans, "LN"]] as const) {
    assert.equal(new Set(rows.map((item) => item.referenceId)).size, rows.length);
    assert.ok(rows.every((item) => new RegExp("^" + prefix + "-\\d{8}-\\d{5}$").test(item.referenceId!)));
  }
  for (const loan of loans) {
    const member = members.find((item) => item.id === loan.memberId)!;
    assert.ok(member.createdAt < loan.createdAt);
    assert.equal(loan.interestMinor, Math.round(loan.principalMinor * 0.05 * loan.termMonths));
    assert.equal(loan.totalDueMinor, loan.principalMinor + loan.interestMinor);
    const savedBeforeLoan = contributions.filter((item) => item.memberId === loan.memberId && item.createdAt <= loan.createdAt)
      .reduce((sum, item) => sum + item.amountMinor, 0);
    assert.ok(savedBeforeLoan >= loan.principalMinor);
    let remaining = loan.totalDueMinor;
    for (const repayment of repayments.filter((item) => item.loanId === loan.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      assert.ok(repayment.createdAt > loan.createdAt);
      assert.ok(repayment.paidAt >= loan.createdAt.slice(0, 10));
      assert.ok(repayment.amountMinor >= Math.min(Math.round(loan.totalDueMinor / loan.termMonths), remaining));
      assert.ok(repayment.amountMinor <= remaining);
      remaining -= repayment.amountMinor;
    }
    assert.equal(loan.status === "paid", remaining === 0);
    const audit = audits.find((item) => item.action === "loan.created" && item.entityId === loan.id)!;
    assert.equal(audit.occurredAt, loan.createdAt);
    assert.equal(audit.details.referenceId, loan.referenceId);
    assert.equal(audit.details.memberName, member.name);
  }
  for (const contribution of contributions) {
    const member = members.find((item) => item.id === contribution.memberId)!;
    assert.ok(member.createdAt < contribution.createdAt);
    const audit = audits.find((item) => item.action === "contribution.recorded" && item.entityId === contribution.id)!;
    assert.equal(audit.occurredAt, contribution.createdAt);
    assert.equal(audit.details.amountMinor, contribution.amountMinor);
    assert.equal(audit.details.referenceId, contribution.referenceId);
  }
  assert.ok(audits.every((item) => item.workspaceId === backup.workspace.id));
  assert.ok(!audits.some((item) => ["member.added", "contribution.payment_recorded"].includes(item.action)));
});

test("demo groups use ordinary payment, lending, distribution and backup paths; reset and clear preserve real groups", async () => {
  const real = await createConfiguredWorkspace({ name: "Real group must survive demo cleanup" });
  const realBefore = await exportWorkspaceBackup(real.id);
  const active = await createSampleWorkspace("active-treasury");
  const activeBackup = await exportWorkspaceBackup(active.id);
  const year = records<FiscalYearRecord>(activeBackup, "fiscalYears")[0];
  const contributions = records<ContributionRecord>(activeBackup, "contributions");
  const weekStart = contributions.map((item) => item.weekStart).sort().at(-1)!;
  const summary = await getWeeklyContributionSummary(active.id, year.id, weekStart);
  assert.ok(summary.members.some((member) => member.paidMinor === 0));
  assert.ok(summary.members.some((member) => member.paidMinor > 0 && member.remainingMinor > 0));
  assert.ok(summary.members.some((member) => member.remainingMinor === 0));
  const partial = summary.members.find((member) => member.paidMinor > 0 && member.remainingMinor > 0)!;
  await recordWeeklyContribution(active.id, year.id, {
    memberId: partial.memberId, weekStart, paidAt: weekStart, amountMinor: partial.remainingMinor,
  });
  const generated = await generateWeeklyContributions(active.id, year.id, weekStart, weekStart);
  assert.ok(generated.membersUpdated > 0);
  assert.equal((await generateWeeklyContributions(active.id, year.id, weekStart, weekStart)).membersUpdated, 0);

  const seededLoans = records<LoanRecord>(activeBackup, "loans");
  const borrower = records<MemberRecord>(activeBackup, "members")
    .find((member) => !seededLoans.some((loan) => loan.memberId === member.id))!;
  const eligibility = await checkLoanEligibility(active.id, year.id, borrower.id);
  assert.equal(eligibility.eligible, true);
  assert.ok(eligibility.availableFundMinor >= 50000 && eligibility.loanLimitMinor >= 50000);
  const newLoan = await createLoan(active.id, year.id, borrower.id, 50000, 3);
  const today = new Date().toLocaleDateString("en-CA");
  await recordLoanRepayment(active.id, year.id, newLoan.id, newLoan.totalDueMinor, today);
  assert.equal((await getLoanRepaymentHistory(active.id, year.id, newLoan.id)).length, 1);
  await assert.rejects(closeFiscalYear(active.id, year.id), /settle|unsettled/i);
  const afterActivity = await exportWorkspaceBackup(active.id);
  const expectedCash = records<ContributionRecord>(afterActivity, "contributions").reduce((sum, item) => sum + item.amountMinor, 0)
    + records<LoanRepaymentRecord>(afterActivity, "loanRepayments").reduce((sum, item) => sum + item.amountMinor, 0)
    - records<LoanRecord>(afterActivity, "loans").reduce((sum, item) => sum + item.principalMinor, 0);
  assert.equal((await getTreasurySnapshot(active.id, year.id)).availableFundMinor, expectedCash);

  const ready = await createSampleWorkspace("year-end-ready");
  const readyBackup = await exportWorkspaceBackup(ready.id);
  const readyYear = records<FiscalYearRecord>(readyBackup, "fiscalYears")[0];
  const preview = await getSinkingFundDistributionPreview(ready.id, readyYear.id);
  assert.equal(preview.eligibleToDistribute, true);
  assert.equal(preview.outstandingLoans, 0);
  assert.equal(preview.lines.length, 120);
  assert.equal(preview.lines.reduce((sum, line) => sum + line.earningsShareMinor, 0), preview.realizedLoanInterestMinor);
  await recordMemberSinkingFundDistribution(ready.id, readyYear.id, preview.lines[0].memberId);
  await assert.rejects(recordMemberSinkingFundDistribution(ready.id, readyYear.id, preview.lines[0].memberId), /already/);
  assert.equal((await getTreasurySnapshot(ready.id, readyYear.id)).availableFundMinor,
    preview.totalDistributionMinor - preview.lines[0].totalMinor);
  const readyWithPayout = await exportWorkspaceBackup(ready.id);
  await restoreWorkspaceBackup(JSON.parse(JSON.stringify(readyWithPayout)));
  const restored = await exportWorkspaceBackup(ready.id);
  for (const name of STORE_NAMES) {
    if (name === "workspaces" || name === "auditLogs") continue;
    assert.deepEqual(restored.records[name], readyWithPayout.records[name]);
  }

  const groupCount = (await getAllRecords<WorkspaceRecord>("workspaces")).length;
  await assert.rejects(resetSampleWorkspace(real.id), /sample group/);
  assert.equal((await getAllRecords<WorkspaceRecord>("workspaces")).length, groupCount);
  const replacement = await resetSampleWorkspace(active.id);
  assert.equal(await getRecord("workspaces", active.id), undefined);
  for (const name of STORE_NAMES) {
    if (name === "workspaces") continue;
    const rows = await getAllRecords<{ workspaceId: string }>(name);
    assert.ok(rows.every((row) => row.workspaceId !== active.id));
  }
  const reclassified: WorkspaceRecord = { ...replacement, isSample: false };
  await putRecord("workspaces", reclassified);
  const protectedBefore = await exportWorkspaceBackup(replacement.id);
  await assert.rejects(resetSampleWorkspace(replacement.id), /sample group/);
  assert.equal(await clearSampleWorkspaces(), 1);
  assert.equal(await getRecord("workspaces", ready.id), undefined);
  const realAfter = await exportWorkspaceBackup(real.id);
  assert.deepEqual(realAfter.workspace, realBefore.workspace);
  assert.deepEqual(realAfter.records, realBefore.records);
  const protectedAfter = await exportWorkspaceBackup(replacement.id);
  assert.deepEqual(protectedAfter.workspace, protectedBefore.workspace);
  assert.deepEqual(protectedAfter.records, protectedBefore.records);
});
