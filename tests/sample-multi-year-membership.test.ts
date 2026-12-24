import test from "node:test";
import assert from "node:assert/strict";
import { buildSampleWorkspaceRecords } from "@/lib/db/sample-workspace";
import { contributionPaymentTiming } from "@/lib/member-payment-timeliness";
import type { FiscalYearRecord, MemberFiscalYearRecord, ContributionRecord, LoanRecord, LoanRepaymentRecord } from "@/lib/db/indexed-db";

test("multi-year sample has isolated rosters, historical status, financial data and mixed payment timing", () => {
  const backup = buildSampleWorkspaceRecords("multi-year-membership", [], new Date("2026-12-24T12:00:00Z"));
  const { workspace } = backup;
  const records = {
    fiscalYears: (backup.records.fiscalYears ?? []) as FiscalYearRecord[],
    memberFiscalYears: (backup.records.memberFiscalYears ?? []) as MemberFiscalYearRecord[],
    contributions: (backup.records.contributions ?? []) as ContributionRecord[],
    loans: (backup.records.loans ?? []) as LoanRecord[],
    loanRepayments: (backup.records.loanRepayments ?? []) as LoanRepaymentRecord[],
  };
  assert.equal(workspace.isSample, true);
  assert.equal(records.fiscalYears.length, 2);
  const old = records.fiscalYears.find(year => year.status === "closed");
  const current = records.fiscalYears.find(year => year.status === "active");
  assert.ok(old && current);
  assert.ok(old.endsOn < current.startsOn);
  assert.equal(current.memberEnrollment, "carry-over");
  const historical = records.memberFiscalYears.filter(row => row.fiscalYearId === old.id);
  const active = records.memberFiscalYears.filter(row => row.fiscalYearId === current.id);
  assert.equal(historical.length, 100);
  assert.equal(active.length, 120);
  const activeIds = new Set(active.map(row => row.memberId));
  const historicalIds = new Set(historical.map(row => row.memberId));
  assert.equal(historical.filter(row => activeIds.has(row.memberId)).length, 90);
  assert.equal(historical.filter(row => !activeIds.has(row.memberId)).length, 10);
  assert.equal(active.filter(row => !historicalIds.has(row.memberId)).length, 30);
  assert.ok(historical.some(row => row.memberStatus === "inactive" && active.some(other => other.memberId === row.memberId && other.memberStatus === "active")));
  assert.ok(historical.some(row => active.some(other => other.memberId === row.memberId && other.allocatedHeads !== row.allocatedHeads)));
  for (const payment of records.contributions) {
    const year = payment.fiscalYearId === old.id ? old : current;
    assert.ok((payment.fiscalYearId === old.id ? historicalIds : activeIds).has(payment.memberId));
    assert.ok(payment.weekStart >= year.startsOn && payment.weekStart <= year.endsOn);
    assert.ok(payment.paidAt >= year.startsOn && payment.paidAt <= year.endsOn);
  }
  const timings = new Set(records.contributions.filter(row => row.fiscalYearId === current.id).map(row => contributionPaymentTiming(row.weekStart, row.paidAt).timing));
  assert.deepEqual(timings, new Set(["on-time", "late", "very-late"]));
  assert.ok(records.loans.some(row => row.fiscalYearId === old.id));
  assert.ok(records.loans.filter(row => row.fiscalYearId === old.id).every(row => row.status === "paid"));
  assert.ok(records.loans.some(row => row.fiscalYearId === current.id && row.status === "active"));
  assert.ok(records.loanRepayments.some(row => row.fiscalYearId === old.id));
});
