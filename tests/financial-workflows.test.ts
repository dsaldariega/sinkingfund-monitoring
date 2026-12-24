import test from "node:test";
import assert from "node:assert/strict";
import { addMember, fixture, getRows } from "./helpers";
import { recordWeeklyContribution, generateWeeklyContributions, getWeeklyContributionSummary, getFiscalYearContributionTotals, getCollectionWeekNumber } from "@/lib/db/contributions";
import { calculateLoanQuote, checkLoanEligibility, createLoan, getLoanPortfolio, getTreasurySnapshot, getTreasuryAndLoanPortfolio, recordLoanRepayment } from "@/lib/db/loans";
import { closeFiscalYear, createFiscalYear } from "@/lib/db/fiscal-years";
import { updateMember } from "@/lib/db/members";
import { getRecord, putRecord, type FiscalYearRecord, type ContributionRecord, type LoanRecord, type TierSettingRecord, type WorkspaceSettingsRecord } from "@/lib/db/indexed-db";
import { financialTransaction } from "@/lib/db/financial-transaction";
import { calculateTreasuryBalance } from "@/lib/db/financial-rules";

async function fund(context: Awaited<ReturnType<typeof fixture>>, memberId: string, weeks = 12) {
  for (let i = 0; i < weeks; i += 1) {
    const date = new Date("2020-01-05T00:00:00.000Z");
    date.setUTCDate(date.getUTCDate() + i * 7);
    const weekStart = date.toISOString().slice(0, 10);
    await recordWeeklyContribution(context.workspace.id, context.year.id, {
      memberId, weekStart, paidAt: weekStart, amountMinor: 5000,
    });
  }
}

test("settlement returns principal once and preserves the original interest snapshot", async () => {
  const context = await fixture();
  const member = await addMember(context, "Borrower");
  await fund(context, member.id);
  const loan = await createLoan(context.workspace.id, context.year.id, member.id, 50000, 3);
  assert.equal(loan.totalDueMinor, 57500);
  assert.match(loan.referenceId!, /^LN-\d{8}-\d{5}$/);
  assert.equal((await getTreasurySnapshot(context.workspace.id, context.year.id)).availableFundMinor, 10000);
  await assert.rejects(recordLoanRepayment(context.workspace.id, context.year.id, loan.id, 1000, "2020-04-01"), /monthly due/);
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, 19167, "2020-04-01");
  await assert.rejects(recordLoanRepayment(context.workspace.id, context.year.id, loan.id, 38334, "2020-05-01"), /exceeds/);
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, 38333, "2020-05-01");
  const [paid] = await getLoanPortfolio(context.workspace.id, context.year.id);
  assert.equal(paid.loan.status, "paid");
  assert.equal(paid.remainingMinor, 0);
  assert.equal(paid.loan.interestMinor, loan.interestMinor);
  assert.equal((await getTreasurySnapshot(context.workspace.id, context.year.id)).availableFundMinor, 67500);
  assert.equal((await checkLoanEligibility(context.workspace.id, context.year.id, member.id)).eligible, true);
});

test("partial-payment policy, overpayment and Sunday/FY boundaries are database rules", async () => {
  const context = await fixture(config => { config.contributions.allowPartialPayments = false; });
  const member = await addMember(context, "Full payer");
  const record = (weekStart: string, paidAt: string, amountMinor = 5000) => recordWeeklyContribution(
    context.workspace.id, context.year.id, { memberId: member.id, weekStart, paidAt, amountMinor });
  await assert.rejects(record("2020-01-05", "2020-01-05", 2500), /Partial contributions/);
  await assert.rejects(record("2019-12-29", "2020-01-05"), /within the selected fiscal year/);
  await assert.rejects(record("2021-01-03", "2020-01-05"), /within the selected fiscal year/);
  await assert.rejects(record("2020-01-05", "2021-01-01"), /within the selected fiscal year/);
  await assert.rejects(record("2020-01-06", "2020-01-06"), /Sunday/);
  await assert.rejects(record("2020-01-05", "2020-01-05", 1.5), /centavos/);
  assert.equal((await getRows("contributions", context.workspace.id)).length, 0);
  const results = await Promise.allSettled([record("2020-01-05", "2020-01-05"), record("2020-01-05", "2020-01-05")]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal((await getRows("contributions", context.workspace.id)).length, 1);
});

test("bulk payments top up partial balances exactly once even across concurrent calls", async () => {
  const context = await fixture();
  const member = await addMember(context, "Partial payer");
  await addMember(context, "Unpaid member");
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 2000,
  });
  const results = await Promise.all([1, 2].map(() => generateWeeklyContributions(context.workspace.id,
    context.year.id, "2020-01-05", "2020-01-05")));
  assert.equal(results.reduce((sum, result) => sum + result.totalGeneratedMinor, 0), 8000);
  const rows = await getRows<ContributionRecord>("contributions", context.workspace.id);
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(row => row.referenceId)).size, rows.length);
  assert.ok(rows.every(row => /^CP-20200105-\d{5}$/.test(row.referenceId!)));
  const summary = await getWeeklyContributionSummary(context.workspace.id, context.year.id, "2020-01-05");
  assert.equal(summary.totalPaidMinor, 10000);
  assert.equal(summary.totalRemainingMinor, 0);
});

test("loans enforce group terms, tier caps, outstanding balance and actual cash", async () => {
  const context = await fixture(config => {
    config.tiers.gold.maximumLoanMinor = 75000;
    config.loans.repaymentTermsMonths = [3];
  });
  const member = await addMember(context, "Gold borrower", "gold");
  const other = await addMember(context, "Second gold", "gold");
  await fund(context, member.id, 20);
  const eligibility = await checkLoanEligibility(context.workspace.id, context.year.id, member.id);
  assert.equal(eligibility.loanLimitMinor, 75000);
  await assert.rejects(createLoan(context.workspace.id, context.year.id, member.id, 50000, 1), /term/);
  await assert.rejects(createLoan(context.workspace.id, context.year.id, member.id, 80000, 3), /tier limit/);
  await createLoan(context.workspace.id, context.year.id, member.id, 75000, 3);
  await assert.rejects(createLoan(context.workspace.id, context.year.id, member.id, 50000, 3), /outstanding/);
  await assert.rejects(createLoan(context.workspace.id, context.year.id, other.id, 50000, 3), /available sinking fund/);
});

test("custom amount tiers use the same cap in eligibility and actual writes", async () => {
  const context = await fixture(config => {
    config.tiers.bronze.loanLimitMode = "custom_amount";
    config.tiers.bronze.maximumLoanMinor = 75000;
  });
  const member = await addMember(context, "Custom borrower");
  const saver = await addMember(context, "Fund provider");
  await fund(context, saver.id, 20);
  assert.equal((await checkLoanEligibility(context.workspace.id, context.year.id, member.id)).loanLimitMinor, 75000);
  await createLoan(context.workspace.id, context.year.id, member.id, 75000, 3);
});

test("concurrent loan creation and FY closure cannot leave a closed year with debt", async () => {
  const context = await fixture();
  const member = await addMember(context, "Concurrent borrower");
  await fund(context, member.id);
  const results = await Promise.allSettled([
    createLoan(context.workspace.id, context.year.id, member.id, 50000, 3),
    closeFiscalYear(context.workspace.id, context.year.id),
  ]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  const year = await getRecord<FiscalYearRecord>("fiscalYears", context.year.id);
  const loans = await getRows<LoanRecord>("loans", context.workspace.id);
  assert.ok((year!.status === "closed" && loans.length === 0) || (year!.status === "active" && loans.length === 1));
});

test("workspace ownership is checked for every financial mutation", async () => {
  const first = await fixture();
  const second = await fixture();
  const member = await addMember(first, "Only first group");
  await assert.rejects(recordWeeklyContribution(first.workspace.id, second.year.id, {
    memberId: member.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 5000,
  }), /not found in this workspace/);
  await assert.rejects(createLoan(second.workspace.id, second.year.id, member.id, 50000, 3), /Active member/);
  assert.equal((await getRows("contributions", second.workspace.id)).length, 0);
});

test("historical out-of-range collections remain readable and unchanged", async () => {
  const context = await fixture();
  const member = await addMember(context, "Historical member");
  const timestamp = "2019-12-29T10:00:00.000Z";
  const legacy: ContributionRecord = { id: crypto.randomUUID(), workspaceId: context.workspace.id,
    fiscalYearId: context.year.id, memberId: member.id, amountMinor: 2000, currency: "PHP",
    weekStart: "2019-12-29", paidAt: "2019-12-29", createdAt: timestamp, updatedAt: timestamp };
  await putRecord("contributions", legacy);
  const summary = await getWeeklyContributionSummary(context.workspace.id, context.year.id, legacy.weekStart);
  assert.equal(summary.totalPaidMinor, 2000);
  assert.deepEqual(await getRecord("contributions", legacy.id), legacy);
});

test("quote math rounds to centavos and rejects unsafe totals", () => {
  assert.equal(calculateLoanQuote(50001, 3, 5).interestMinor, 7500);
  assert.equal(calculateLoanQuote(50001, 9, 0.1).interestMinor, 450);
  assert.equal(calculateLoanQuote(50000, 3, 0).totalDueMinor, 50000);
  assert.throws(() => calculateLoanQuote(Number.MAX_SAFE_INTEGER, 9, 100), /centavo range/);
  assert.throws(() => calculateLoanQuote(50000, 7), /supported/);
  assert.equal(calculateLoanQuote(Number.MAX_SAFE_INTEGER, 3, 0).monthlyDueMinor, 3002399751580330);
});

test("legacy FY defaults retain the group's configured custom loan policy", async () => {
  const context = await fixture(config => {
    config.tiers.bronze.loanLimitMode = "custom_amount";
    config.tiers.bronze.maximumLoanMinor = 75000;
  });
  const borrower = await addMember(context, "Legacy custom borrower");
  const saver = await addMember(context, "Legacy fund provider");
  await fund(context, saver.id, 20);
  const tier = (await getRows<TierSettingRecord>("tierSettings", context.workspace.id)).find(row => row.tier === "bronze")!;
  delete tier.settings.loanPolicyVersion;
  tier.settings.loanLimitMode = "member_contribution";
  tier.settings.maximumLoanMinor = null;
  await putRecord("tierSettings", tier);
  assert.equal((await checkLoanEligibility(context.workspace.id, context.year.id, borrower.id)).loanLimitMinor, 75000);
  await createLoan(context.workspace.id, context.year.id, borrower.id, 75000, 3);
});

test("read and write rates agree for restored settings with only the group configuration", async () => {
  const context = await fixture(config => { config.contributions.amountPerHeadMinor = 7500; });
  const member = await addMember(context, "Restored policy");
  const settings = (await getRows<WorkspaceSettingsRecord>("workspaceSettings", context.workspace.id))[0];
  delete settings.settings.weeklyContributionPerHeadMinor;
  await putRecord("workspaceSettings", settings);
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 7500,
  });
  const summary = await getWeeklyContributionSummary(context.workspace.id, context.year.id, "2020-01-05");
  assert.equal(summary.perHeadMinor, 7500);
  assert.equal(summary.totalRemainingMinor, 0);
});

test("a write that would overflow fiscal-year totals rolls back its record and audit", async () => {
  const context = await fixture(config => { config.contributions.amountPerHeadMinor = Number.MAX_SAFE_INTEGER; });
  const first = await addMember(context, "Maximum payer");
  const second = await addMember(context, "One cent too many");
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: first.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: Number.MAX_SAFE_INTEGER,
  });
  const beforeAudits = await getRows("auditLogs", context.workspace.id);
  await assert.rejects(recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: second.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 1,
  }), /centavo range/);
  assert.equal((await getRows("contributions", context.workspace.id)).length, 1);
  assert.deepEqual(await getRows("auditLogs", context.workspace.id), beforeAudits);
  assert.equal((await getTreasurySnapshot(context.workspace.id, context.year.id)).availableFundMinor, Number.MAX_SAFE_INTEGER);
});

test("closed FY ledgers retain prior members and ignore members registered in later years", async () => {
  const context = await fixture();
  const original = await addMember(context, "Old year member");
  await fund(context, original.id, 1);
  await closeFiscalYear(context.workspace.id, context.year.id);
  const nextYear = await createFiscalYear(context.workspace.id, {
    name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31", distributionOn: "2022-01-02",
  });
  await addMember({ ...context, year: nextYear }, "New year member");
  await updateMember(context.workspace.id, original.id, { status: "inactive" });
  const summary = await getWeeklyContributionSummary(context.workspace.id, context.year.id, "2020-01-05");
  assert.equal(summary.members.length, 1);
  assert.equal(summary.members[0].memberId, original.id);
  assert.equal(summary.totalPaidMinor, 5000);
});

test("pending/approved undisbursed records do not reduce cash; payouts do", async () => {
  const context = await fixture();
  const member = await addMember(context, "Treasury context");
  await fund(context, member.id);
  await financialTransaction(context.workspace.id, context.year.id, "readonly", snapshot => {
    const timestamp = new Date().toISOString();
    snapshot.loans.push({ id: "pending", workspaceId: context.workspace.id, fiscalYearId: context.year.id,
      memberId: member.id, principalMinor: 50000, interestMinor: 2500, totalDueMinor: 52500,
      currency: "PHP", termMonths: 1, status: "pending", createdAt: timestamp, updatedAt: timestamp });
    snapshot.distributions.push({ id: "paid", workspaceId: context.workspace.id, fiscalYearId: context.year.id,
      memberId: member.id, memberName: member.name, contributionMinor: 5000, earningsShareMinor: 0,
      totalMinor: 5000, currency: "PHP", distributionOn: "2021-01-03", paidAt: timestamp,
      allocationMethod: "contribution_weighted", createdAt: timestamp, updatedAt: timestamp });
    assert.equal(calculateTreasuryBalance(snapshot), 55000);
  });
});


test("portfolio and weekly summaries aggregate multiple payments without mixing fiscal years", async () => {
  const context = await fixture();
  const first = await addMember(context, "First borrower");
  const second = await addMember(context, "Second borrower");
  await fund(context, first.id, 12);
  await fund(context, second.id, 12);
  const week = "2020-03-29";
  // A payment for another FY in the same workspace must not leak into this view.
  const otherYearId = crypto.randomUUID();
  await putRecord("contributions", {
    id: crypto.randomUUID(), workspaceId: context.workspace.id, fiscalYearId: otherYearId,
    memberId: first.id, amountMinor: 9000, currency: "PHP", weekStart: week,
    paidAt: week, createdAt: "2020-03-29T00:00:00.000Z", updatedAt: "2020-03-29T00:00:00.000Z",
  } satisfies ContributionRecord);
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: first.id, weekStart: week, paidAt: week, amountMinor: 1000,
  });
  const weekly = await getWeeklyContributionSummary(context.workspace.id, context.year.id, week);
  assert.equal(weekly.members.find(row => row.memberId === first.id)?.paidMinor, 1000);
  assert.equal(weekly.members.find(row => row.memberId === second.id)?.paidMinor, 0);
  const totals = await getFiscalYearContributionTotals(context.workspace.id, context.year.id);
  assert.equal(totals[first.id], 61000);
  assert.equal(totals[second.id], 60000);
  assert.equal(await getCollectionWeekNumber(context.workspace.id, context.year.id, week), 13);

  // Use the supported PHP 500 minimum; the test is about FY isolation and aggregation.
  await assert.rejects(createLoan(context.workspace.id, context.year.id, first.id, 20000, 3), /minimum|at least/);
  const firstLoan = await createLoan(context.workspace.id, context.year.id, first.id, 50000, 3);
  const secondLoan = await createLoan(context.workspace.id, context.year.id, second.id, 50000, 3);
  await recordLoanRepayment(context.workspace.id, context.year.id, firstLoan.id, 19167, "2020-04-01");
  await recordLoanRepayment(context.workspace.id, context.year.id, firstLoan.id, 19167, "2020-04-08");
  await recordLoanRepayment(context.workspace.id, context.year.id, secondLoan.id, 19167, "2020-04-01");
  const portfolio = await getLoanPortfolio(context.workspace.id, context.year.id);
  const overview = await getTreasuryAndLoanPortfolio(context.workspace.id, context.year.id);
  assert.deepEqual(overview.portfolio, portfolio);
  assert.deepEqual(overview.treasury, await getTreasurySnapshot(context.workspace.id, context.year.id));
  assert.equal(portfolio.find(row => row.loan.id === firstLoan.id)?.paidMinor, 38334);
  assert.equal(portfolio.find(row => row.loan.id === secondLoan.id)?.paidMinor, 19167);
  assert.equal(portfolio.find(row => row.loan.id === firstLoan.id)?.remainingMinor, 19166);
  assert.equal(portfolio.find(row => row.loan.id === secondLoan.id)?.remainingMinor, 38333);
});
