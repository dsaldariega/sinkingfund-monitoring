import assert from "node:assert/strict";
import test from "node:test";
import { addMember, fixture, getRows } from "./helpers";
import {
  createDefaultGroupConfiguration,
  validateGroupConfiguration,
  type GroupConfiguration,
} from "@/lib/db/group-configuration";
import { SUPPORTED_LOAN_TERMS, calculateLoanQuote } from "@/lib/db/loan-calculations";
import { createConfiguredWorkspace, deleteWorkspacePermanently, listWorkspaces } from "@/lib/db/workspaces";
import { getWeeklyContributionSummary, recordWeeklyContribution } from "@/lib/db/contributions";
import { getContributionOverpaidMinor, getContributionPaymentStatus } from "@/lib/db/contribution-status";
import { createLoan, recordLoanRepayment } from "@/lib/db/loans";
import {
  exportWorkspaceBackup,
  restoreWorkspaceBackup,
  validateWorkspaceBackup,
  type WorkspaceBackup,
} from "@/lib/db/workspace-backup";
import type {
  AuditLogRecord,
  ContributionRecord,
  LoanRecord,
  WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import { STORE_NAMES } from "@/lib/db/indexed-db";

function backupConfiguration(backup: WorkspaceBackup): GroupConfiguration {
  const settings = backup.records.workspaceSettings![0] as WorkspaceSettingsRecord;
  return settings.settings.groupConfiguration as GroupConfiguration;
}

test("new group configuration accepts only calculator-supported repayment terms", () => {
  const supported = createDefaultGroupConfiguration();
  supported.loans.repaymentTermsMonths = [...SUPPORTED_LOAN_TERMS];
  assert.deepEqual(validateGroupConfiguration(supported), supported);
  for (const terms of [[7], [8], [3, 7], [0], [10], [1.5], [1, 1], []]) {
    const configuration = structuredClone(supported);
    configuration.loans.repaymentTermsMonths = terms;
    assert.throws(() => validateGroupConfiguration(configuration), /supported repayment terms/);
    assert.deepEqual(configuration.loans.repaymentTermsMonths, terms);
  }
  const legacy = structuredClone(supported);
  legacy.loans.repaymentTermsMonths = [1, 7, 8, 9];
  const validated = validateGroupConfiguration(legacy, { allowLegacyLoanTerms: true });
  assert.deepEqual(validated, legacy);
  assert.notEqual(validated, legacy);
});

test("new group creation rejects legacy-only terms before saving any workspace", async () => {
  const before = await listWorkspaces();
  for (const term of [7, 8]) {
    const configuration = createDefaultGroupConfiguration();
    configuration.loans.repaymentTermsMonths = [term];
    await assert.rejects(createConfiguredWorkspace({
      name: "Unsupported term " + term,
      configuration,
    }), /supported repayment terms/);
  }
  assert.deepEqual(await listWorkspaces(), before);
});

test("contribution statuses use paid versus due even when remaining balances are clamped", () => {
  const cases = [
    { dueMinor: 5000, paidMinor: 0, remainingMinor: 5000, status: "UNPAID", overpaidMinor: 0 },
    { dueMinor: 5000, paidMinor: 2000, remainingMinor: 3000, status: "PARTIAL", overpaidMinor: 0 },
    { dueMinor: 5000, paidMinor: 5000, remainingMinor: 0, status: "PAID", overpaidMinor: 0 },
    { dueMinor: 5000, paidMinor: 7500, remainingMinor: 0, status: "OVERPAID", overpaidMinor: 2500 },
    { dueMinor: 0, paidMinor: 0, remainingMinor: 0, status: "PAID", overpaidMinor: 0 },
    { dueMinor: 0, paidMinor: 100, remainingMinor: 0, status: "OVERPAID", overpaidMinor: 100 },
  ];
  for (const amounts of cases) {
    assert.equal(getContributionPaymentStatus(amounts), amounts.status);
    assert.equal(getContributionOverpaidMinor(amounts), amounts.overpaidMinor);
    assert.equal(amounts.remainingMinor, Math.max(amounts.dueMinor - amounts.paidMinor, 0));
  }
});

test("restored historical excess stays visible without offsetting unpaid members or altering payments", async () => {
  const context = await fixture();
  const paid = await addMember(context, "Paid member");
  const partial = await addMember(context, "Partial member");
  const unpaid = await addMember(context, "Unpaid member");
  const overpaid = await addMember(context, "Historical excess");
  for (const [memberId, amountMinor] of [[paid.id, 5000], [partial.id, 2000], [overpaid.id, 5000]] as const) {
    await recordWeeklyContribution(context.workspace.id, context.year.id, {
      memberId, amountMinor, weekStart: "2020-01-05", paidAt: "2020-01-05",
    });
  }
  const backup = await exportWorkspaceBackup(context.workspace.id);
  const legacyPayment = (backup.records.contributions as ContributionRecord[])
    .find((row) => row.memberId === overpaid.id)!;
  legacyPayment.amountMinor = 7500;
  assert.deepEqual(validateWorkspaceBackup(backup), backup);
  await restoreWorkspaceBackup(backup);

  const summary = await getWeeklyContributionSummary(context.workspace.id, context.year.id, "2020-01-05");
  const byMember = new Map(summary.members.map((row) => [row.memberId, row]));
  assert.equal(getContributionPaymentStatus(byMember.get(paid.id)!), "PAID");
  assert.equal(getContributionPaymentStatus(byMember.get(partial.id)!), "PARTIAL");
  assert.equal(getContributionPaymentStatus(byMember.get(unpaid.id)!), "UNPAID");
  assert.equal(getContributionPaymentStatus(byMember.get(overpaid.id)!), "OVERPAID");
  assert.equal(byMember.get(overpaid.id)!.remainingMinor, 0);
  assert.equal(summary.totalDueMinor, 20000);
  assert.equal(summary.totalPaidMinor, 14500);
  assert.equal(summary.totalRemainingMinor, 8000);
  assert.equal(summary.members.reduce((sum, row) => sum + getContributionOverpaidMinor(row), 0), 2500);

  await assert.rejects(recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: overpaid.id, amountMinor: 1, weekStart: "2020-01-05", paidAt: "2020-01-05",
  }), /exceeds the remaining/);
  assert.deepEqual(await getRows<ContributionRecord>("contributions", context.workspace.id), backup.records.contributions);
});

test("legacy backup terms and historical loan snapshots survive validation and restore unchanged", async () => {
  const context = await fixture((configuration) => { configuration.contributions.amountPerHeadMinor = 100000; });
  const member = await addMember(context, "Historical borrower");
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, amountMinor: 100000, weekStart: "2020-01-05", paidAt: "2020-01-05",
  });
  const loan = await createLoan(context.workspace.id, context.year.id, member.id, 50000, 3);
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, 20000, "2020-02-01");
  const original = await exportWorkspaceBackup(context.workspace.id);

  // Historical loan terms are snapshots, not new quote requests; even older longer terms remain readable.
  for (const historicalTerm of [7, 8, 12]) {
    const legacy = structuredClone(original);
    backupConfiguration(legacy).loans.repaymentTermsMonths = [7, 8];
    const historicalLoan = (legacy.records.loans as LoanRecord[]).find((row) => row.id === loan.id)!;
    historicalLoan.termMonths = historicalTerm;
    const loanAudit = (legacy.records.auditLogs as AuditLogRecord[])
      .find((row) => row.action === "loan.created" && row.entityId === loan.id)!;
    loanAudit.details.termMonths = historicalTerm;

    assert.throws(() => validateGroupConfiguration(backupConfiguration(legacy)), /supported repayment terms/);
    assert.throws(() => calculateLoanQuote(50000, historicalTerm), /supported repayment duration/);
    assert.deepEqual(validateWorkspaceBackup(legacy), legacy);
    await restoreWorkspaceBackup(legacy);
    const restored = await exportWorkspaceBackup(context.workspace.id);
    assert.deepEqual(backupConfiguration(restored), backupConfiguration(legacy));
    for (const store of ["contributions", "loans", "loanRepayments"] as const) {
      assert.deepEqual(restored.records[store], legacy.records[store], store);
    }
    assert.equal((restored.records.loans![0] as LoanRecord).interestMinor, loan.interestMinor);
    assert.equal((restored.records.loans![0] as LoanRecord).totalDueMinor, loan.totalDueMinor);
  }
});

test("legacy term compatibility does not admit invalid, duplicate, or missing term selections", async () => {
  const context = await fixture();
  const original = await exportWorkspaceBackup(context.workspace.id);
  for (const terms of [[0], [10], [1.5], [7, 7], []]) {
    const invalid = structuredClone(original);
    backupConfiguration(invalid).loans.repaymentTermsMonths = terms;
    assert.throws(() => validateWorkspaceBackup(invalid), /repayment terms/);
  }
});

test("restore aborts without writes when group presence differs from the reviewed confirmation", async () => {
  const context = await fixture();
  const member = await addMember(context, "Existing payment");
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, amountMinor: 2000, weekStart: "2020-01-05", paidAt: "2020-01-05",
  });
  const backup = await exportWorkspaceBackup(context.workspace.id);
  await addMember(context, "Keep this newer member");
  const before = await exportWorkspaceBackup(context.workspace.id);

  await assert.rejects(restoreWorkspaceBackup(backup, { expectedWorkspaceExists: false }), /presence changed.*No data was restored/);
  const after = await exportWorkspaceBackup(context.workspace.id);
  assert.deepEqual(after.workspace, before.workspace);
  assert.deepEqual(after.records, before.records);

  await deleteWorkspacePermanently(context.workspace.id);
  const otherWorkspaces = await listWorkspaces();
  await assert.rejects(restoreWorkspaceBackup(backup, { expectedWorkspaceExists: true }), /presence changed.*No data was restored/);
  assert.deepEqual(await listWorkspaces(), otherWorkspaces);
  for (const store of STORE_NAMES) {
    if (store !== "workspaces") assert.deepEqual(await getRows(store, context.workspace.id), [], store);
  }

  // The explicit guard still permits the two operations the administrator actually reviewed.
  assert.equal((await restoreWorkspaceBackup(backup, { expectedWorkspaceExists: false })).id, context.workspace.id);
  assert.equal((await restoreWorkspaceBackup(backup, { expectedWorkspaceExists: true })).id, context.workspace.id);
});
