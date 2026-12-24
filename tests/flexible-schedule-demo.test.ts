import test from "node:test";
import assert from "node:assert/strict";
import { buildSampleWorkspaceRecords, type SampleWorkspaceScenario } from "@/lib/db/sample-workspace";
import { isCollectionDate, listCollectionDates, resolveCollectionSchedule, type CollectionSchedule } from "@/lib/db/collection-schedule";
import { validateWorkspaceBackup } from "@/lib/db/workspace-backup";
import type { ContributionRecord, FiscalYearRecord, LoanRecord, LoanRepaymentRecord, MemberRecord } from "@/lib/db/indexed-db";

const cases: Array<{ scenario: SampleWorkspaceScenario; schedule: CollectionSchedule }> = [
  { scenario: "daily-collections", schedule: { frequency: "daily" } },
  { scenario: "friday-collections", schedule: { frequency: "weekly", collectionDay: 5 } },
  { scenario: "kinsenas-collections", schedule: { frequency: "kinsenas" } },
  { scenario: "monthly-collections", schedule: { frequency: "monthly", collectionDay: 31 } },
];

for (const { scenario, schedule } of cases) {
  test(scenario + " seeds valid, isolated scheduled contributions and loans", () => {
    const sample = buildSampleWorkspaceRecords(scenario, [], new Date(2028, 1, 29, 12));
    const [year] = sample.records.fiscalYears as FiscalYearRecord[];
    const contributions = sample.records.contributions as ContributionRecord[];
    const loans = sample.records.loans as LoanRecord[];
    const repayments = sample.records.loanRepayments as LoanRepaymentRecord[];
    const members = sample.records.members as MemberRecord[];
    assert.equal(sample.workspace.isSample, true);
    assert.equal(members.length, 120);
    assert.deepEqual(resolveCollectionSchedule(year), schedule);
    assert.ok(contributions.length > 0);
    assert.ok(new Set(loans.map(row => row.memberId)).size >= 20);
    assert.ok(new Set(loans.map(row => row.principalMinor)).size >= 3);
    assert.ok(new Set(loans.map(row => row.termMonths)).size >= 4);
    assert.ok(loans.every(row => row.principalMinor >= 50000 && row.principalMinor % 50000 === 0));
    const repaymentTotals = new Map<string, number>();
    for (const row of repayments) repaymentTotals.set(row.loanId, (repaymentTotals.get(row.loanId) ?? 0) + row.amountMinor);
    assert.ok(loans.some(row => row.status === "paid" && repaymentTotals.get(row.id) === row.totalDueMinor));
    assert.ok(loans.some(row => row.status === "active" && !repaymentTotals.has(row.id)));
    assert.ok(loans.some(row => row.status === "active" && (repaymentTotals.get(row.id) ?? 0) > 0));
    assert.ok(new Set(repayments.map(row => row.memberId)).size >= 20);
    const counts = new Map<string, number>();
    for (const row of contributions) counts.set(row.memberId, (counts.get(row.memberId) ?? 0) + 1);
    assert.ok([...counts.values()].filter(count => count >= 20).length >= 24);
    assert.ok(contributions.some(row => row.paidAt < row.weekStart));
    assert.ok(contributions.some(row => row.paidAt > row.weekStart));
    assert.ok(contributions.some(row => row.notes === "Remaining contribution balance settled."));
    assert.ok(contributions.every(row =>
      row.workspaceId === sample.workspace.id && row.fiscalYearId === year.id &&
      isCollectionDate(schedule, row.weekStart) &&
      row.weekStart >= year.startsOn && row.weekStart <= "2028-02-29" &&
      row.paidAt >= year.startsOn && row.paidAt <= "2028-02-29"));
    const actualDates = [...new Set(contributions.map(row => row.weekStart))].sort();
    assert.deepEqual(actualDates, listCollectionDates({ startsOn: year.startsOn, endsOn: "2028-02-29" }, schedule).slice(-30));
    if (schedule.frequency === "monthly" || schedule.frequency === "kinsenas") {
      assert.ok(actualDates.includes("2028-02-29"));
    }
    assert.equal(validateWorkspaceBackup(sample).version, 1);
  });
}
