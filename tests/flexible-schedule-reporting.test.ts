import test from "node:test";
import assert from "node:assert/strict";
import { fixture, addMember } from "./helpers";
import { recordContribution, getCollectionSummary, getFiscalYearContributionTotals } from "@/lib/db/contributions";
import { createLoan, recordLoanRepayment } from "@/lib/db/loans";
import { closeFiscalYear } from "@/lib/db/fiscal-years";
import { getSinkingFundDistributionPreview, recordMemberSinkingFundDistribution } from "@/lib/db/distributions";
import { getMemberStatementSnapshot } from "@/lib/db/member-statements";
import { exportWorkspaceBackup, restoreWorkspaceBackup, validateWorkspaceBackup } from "@/lib/db/workspace-backup";
import { localDateKey } from "@/lib/db/financial-rules";
import { listCollectionDates, type CollectionSchedule } from "@/lib/db/collection-schedule";

const schedules: CollectionSchedule[] = [
  { frequency: "daily" }, { frequency: "weekly", collectionDay: 5 },
  { frequency: "kinsenas" }, { frequency: "monthly", collectionDay: 31 },
];

for (const schedule of schedules) {
  test(schedule.frequency + ": statements, collection report totals and payouts use actual paid centavos", async () => {
    const context = await fixture(configuration => {
      configuration.contributions.frequency = schedule.frequency;
      configuration.contributions.collectionDay = "collectionDay" in schedule ? schedule.collectionDay : 0;
      configuration.contributions.scheduleVersion = 1;
      configuration.contributions.amountPerHeadMinor = 100000;
    });
    const { workspace, year } = context;
    const first = await addMember(context, "First contributor");
    const second = await addMember(context, "Second contributor");
    const date = listCollectionDates(year, schedule)[0];
    await recordContribution(workspace.id, year.id, { memberId: first.id, weekStart: date, paidAt: date, amountMinor: 100000 });
    await recordContribution(workspace.id, year.id, { memberId: second.id, weekStart: date, paidAt: date, amountMinor: 50000 });
    const report = await getCollectionSummary(workspace.id, year.id, date);
    assert.equal(report.totalDueMinor, 200000);
    assert.equal(report.totalPaidMinor, 150000);
    assert.equal(report.totalRemainingMinor, 50000);
    const totals = await getFiscalYearContributionTotals(workspace.id, year.id);
    assert.equal(totals[first.id], 100000);
    assert.equal(totals[second.id], 50000);

    const loan = await createLoan(workspace.id, year.id, first.id, 50000, 3);
    // Existing loan repayment rules allow settlement outside FY calendar dates.
    await recordLoanRepayment(workspace.id, year.id, loan.id, loan.totalDueMinor, localDateKey());
    await closeFiscalYear(workspace.id, year.id);
    const preview = await getSinkingFundDistributionPreview(workspace.id, year.id);
    assert.equal(preview.totalContributionsMinor, 150000);
    assert.equal(preview.realizedLoanInterestMinor, 7500);
    assert.equal(preview.totalDistributionMinor, 157500);
    assert.equal(preview.eligibleToDistribute, true);
    const expected = [[first.id, 100000, 5000, 105000], [second.id, 50000, 2500, 52500]] as const;
    for (const [id, paid, earnings, payout] of expected) {
      const line = preview.lines.find(row => row.memberId === id)!;
      const statement = await getMemberStatementSnapshot(workspace.id, year.id, id);
      assert.deepEqual(statement.fiscalYear.collectionSchedule, schedule);
      assert.deepEqual([line.contributionMinor, line.earningsShareMinor, line.totalMinor], [paid, earnings, payout]);
      assert.deepEqual([statement.totalFiscalYearContributionsMinor, statement.estimatedFiscalYearEarningsMinor, statement.estimatedFiscalYearPayoutMinor], [paid, earnings, payout]);
      assert.equal(statement.contributions[0].weekStart, date);
    }
    await recordMemberSinkingFundDistribution(workspace.id, year.id, first.id);
    const backup = await exportWorkspaceBackup(workspace.id);
    assert.equal(validateWorkspaceBackup(backup).version, 1);
    await restoreWorkspaceBackup(backup, { expectedWorkspaceExists: true });
    const restored = await getMemberStatementSnapshot(workspace.id, year.id, first.id);
    assert.equal(restored.estimatedFiscalYearPayoutMinor, 105000);
    assert.ok(restored.payoutRecordedAt);
    assert.deepEqual(restored.fiscalYear.collectionSchedule, schedule);
  });
}
