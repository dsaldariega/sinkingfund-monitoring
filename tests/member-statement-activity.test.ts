import test from "node:test";
import assert from "node:assert/strict";
import { loanIssueDate, memberStatementActivity } from "@/lib/member-statement-activity";
import type { LoanRecord, LoanRepaymentRecord, ContributionRecord } from "@/lib/db/indexed-db";

const base = { workspaceId: "group", fiscalYearId: "fy", memberId: "member", currency: "PHP", createdAt: "2027-12-10T16:30:00Z", updatedAt: "2027-12-10T16:30:00Z" };
const loan: LoanRecord = { ...base, id: "loan", referenceId: "LN-20271211-00001", principalMinor: 50000, interestMinor: 2500, totalDueMinor: 52500, termMonths: 1, status: "paid" };
const repayment: LoanRepaymentRecord = { ...base, id: "repayment", loanId: loan.id, paidAt: "2027-12-15", amountMinor: 52500 };
const contribution: ContributionRecord = { ...base, id: "contribution", weekStart: "2027-12-05", paidAt: "2027-12-05", amountMinor: 5000 };
const records = { loans: [loan, { ...loan, id: "pending", status: "pending" as const }], repayments: [repayment], contributions: [contribution] };

test("full FY includes late settlements and matches recorded outstanding balance", () => {
  const full = memberStatementActivity(records, { start: "2026-12-13", end: "2027-12-12", label: "FY" }, "2027-12-12", true);
  assert.deepEqual(full.loansIssued.map(row => row.id), [loan.id]);
  assert.deepEqual(full.repayments.map(row => row.id), [repayment.id]);
  assert.equal(full.contributions.length, 1);
  assert.equal(full.fyOutstanding, 0);
  assert.equal(full.outstandingAsOfEnd, 0);
  assert.equal(full.loanBalance(loan), 0);
  assert.equal(full.outsideFyDates, true);
});

test("filtered history preserves historical balances and full FY totals independently", () => {
  const filtered = memberStatementActivity(records, { start: "2027-12-01", end: "2027-12-12", label: "December" }, "2027-12-12", false);
  assert.equal(filtered.repayments.length, 0);
  assert.equal(filtered.loansIssued.length, 1);
  assert.equal(filtered.outstandingAsOfEnd, 52500);
  assert.equal(filtered.loanBalance(loan), 52500);
  assert.equal(filtered.fyOutstanding, 0);
  const earlier = memberStatementActivity(records, { start: "2027-11-01", end: "2027-11-30", label: "November" }, "2027-11-30", false);
  assert.equal(earlier.loansIssued.length, 0);
  assert.equal(earlier.outstandingAsOfEnd, 0);
});

test("loan issue date preserves the local calendar day stored in the reference", () => {
  assert.equal(loanIssueDate(loan), "2027-12-11");
});
