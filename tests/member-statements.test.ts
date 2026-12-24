import test from "node:test";
import assert from "node:assert/strict";
import { addMember, fixture, getRows } from "./helpers";
import { recordWeeklyContribution } from "@/lib/db/contributions";
import { createLoan, recordLoanRepayment } from "@/lib/db/loans";
import { getMemberStatementSnapshot } from "@/lib/db/member-statements";
import { getSinkingFundDistributionPreview } from "@/lib/db/distributions";
import type { ContributionRecord, LoanRepaymentRecord } from "@/lib/db/indexed-db";

test("member statements use the same FY interest allocation as distributions without writing records", async () => {
  const context = await fixture();
  const first = await addMember(context, "First saver");
  const second = await addMember(context, "Second saver");
  for (let week = 0; week < 12; week += 1) {
    const date = new Date("2020-01-05T00:00:00.000Z");
    date.setUTCDate(date.getUTCDate() + week * 7);
    const weekStart = date.toISOString().slice(0, 10);
    await recordWeeklyContribution(context.workspace.id, context.year.id, {
      memberId: first.id, weekStart, paidAt: weekStart, amountMinor: 5000,
    });
    await recordWeeklyContribution(context.workspace.id, context.year.id, {
      memberId: second.id, weekStart, paidAt: weekStart, amountMinor: 5000,
    });
  }
  const loan = await createLoan(context.workspace.id, context.year.id, first.id, 50000, 3);
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, 19167, "2020-04-01");
  const before = {
    contributions: (await getRows<ContributionRecord>("contributions", context.workspace.id)).length,
    repayments: (await getRows<LoanRepaymentRecord>("loanRepayments", context.workspace.id)).length,
  };
  const [statement, preview] = await Promise.all([
    getMemberStatementSnapshot(context.workspace.id, context.year.id, first.id),
    getSinkingFundDistributionPreview(context.workspace.id, context.year.id),
  ]);
  const expected = preview.lines.find((line) => line.memberId === first.id);
  assert.ok(expected);
  assert.equal(statement.memberName, first.name);
  assert.equal(statement.totalFiscalYearContributionsMinor, expected.contributionMinor);
  assert.equal(statement.estimatedFiscalYearEarningsMinor, expected.earningsShareMinor);
  assert.equal(statement.estimatedFiscalYearPayoutMinor, expected.totalMinor);
  assert.equal(statement.realizedFiscalYearInterestMinor, preview.realizedLoanInterestMinor);
  assert.equal(statement.contributions.length, 12);
  assert.equal(statement.loans.length, 1);
  assert.equal(statement.repayments.length, 1);
  const secondStatement = await getMemberStatementSnapshot(context.workspace.id, context.year.id, second.id);
  assert.equal(statement.estimatedFiscalYearEarningsMinor + secondStatement.estimatedFiscalYearEarningsMinor, preview.realizedLoanInterestMinor);
  assert.equal((await getRows<ContributionRecord>("contributions", context.workspace.id)).length, before.contributions);
  assert.equal((await getRows<LoanRepaymentRecord>("loanRepayments", context.workspace.id)).length, before.repayments);
});

test("member statements reject cross-workspace and unknown member reads", async () => {
  const a = await fixture();
  const b = await fixture();
  const member = await addMember(a, "Original group member");
  await assert.rejects(
    getMemberStatementSnapshot(b.workspace.id, a.year.id, member.id),
    /not found in this workspace/,
  );
  await assert.rejects(
    getMemberStatementSnapshot(b.workspace.id, b.year.id, member.id),
    /Member was not found in this group/,
  );
});
