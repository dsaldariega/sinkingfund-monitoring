import assert from "node:assert/strict";
import test from "node:test";
import { addMember, fixture, getRows } from "./helpers";
import { createMember, updateMember } from "@/lib/db/members";
import {
  activateFiscalYear, assignMemberToFiscalYear, closeFiscalYear, createFiscalYear,
  deleteFiscalYear, getFiscalYearConfiguration, updateFiscalYear, updateTierSetting,
} from "@/lib/db/fiscal-years";
import { createConfiguredWorkspace, archiveWorkspace } from "@/lib/db/workspaces";
import { createDefaultGroupConfiguration } from "@/lib/db/group-configuration";
import { getWorkspaceFinancialSettings, updateWorkspaceFinancialSettings } from "@/lib/db/workspace-settings";
import { recordWeeklyContribution } from "@/lib/db/contributions";
import { createLoan, recordLoanRepayment } from "@/lib/db/loans";
import { localDateKey } from "@/lib/db/financial-rules";
import type { AuditLogRecord, ContributionRecord, FiscalYearRecord, MemberFiscalYearRecord, MemberRecord, WorkspaceSettingsRecord } from "@/lib/db/indexed-db";
import { putRecord } from "@/lib/db/indexed-db";

test("member creation validates tier and atomically saves the profile, allocation and scoped audit", async () => {
  const context = await fixture();
  const workspaceId = context.workspace.id;
  await assert.rejects(createMember(workspaceId, {
    name: "Too many Bronze heads", heads: 3, fiscalYearId: context.year.id, tier: "bronze",
  }), /maximum of 2/);
  assert.equal((await getRows("members", workspaceId)).length, 0);
  assert.equal((await getRows("memberFiscalYears", workspaceId)).length, 0);
  assert.equal((await getRows<AuditLogRecord>("auditLogs", workspaceId)).filter(row => row.action === "member.created").length, 0);
  const member = await addMember(context, "Silver member", "silver", 3);
  const assignments = await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspaceId);
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].memberId, member.id);
  assert.equal(assignments[0].tier, "silver");
  assert.equal(assignments[0].allocatedHeads, 3);
  const audit = (await getRows<AuditLogRecord>("auditLogs", workspaceId)).find(row => row.action === "member.created")!;
  assert.equal(audit.fiscalYearId, context.year.id);
  assert.deepEqual(audit.details, { name: "Silver member", heads: 3, tier: "silver" });
  await assert.rejects(createMember(workspaceId, { name: "  silver   MEMBER ", heads: 1 }), /already exists/);
});

test("concurrent registrations cannot exceed the active member capacity", async () => {
  const context = await fixture(config => { config.information.maxMembers = 1; config.information.totalAvailableHeads = 2; });
  const outcomes = await Promise.allSettled([
    addMember(context, "First member"), addMember(context, "Second member"),
  ]);
  assert.equal(outcomes.filter(outcome => outcome.status === "fulfilled").length, 1);
  const failure = outcomes.find(outcome => outcome.status === "rejected");
  assert.match(String(failure?.reason), /maximum of 1 active members/);
  assert.equal((await getRows("members", context.workspace.id)).length, 1);
  assert.equal((await getRows("memberFiscalYears", context.workspace.id)).length, 1);
});

test("deactivation frees live heads while preserving financial history and reactivation rechecks capacity", async () => {
  const context = await fixture(config => { config.information.maxMembers = 3; config.information.totalAvailableHeads = 3; });
  const member = await addMember(context, "Historical member", "silver", 2);
  await addMember(context, "Continuing member");
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 10000,
  });
  const priorAssignment = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).find(row => row.memberId === member.id);
  assert.ok(priorAssignment);
  const priorContributions = await getRows<ContributionRecord>("contributions", context.workspace.id);
  await updateMember(context.workspace.id, member.id, { status: "inactive" });
  const replacement = await addMember(context, "Replacement", "bronze", 2);
  const inactiveAssignment = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).find(row => row.memberId === member.id);
  assert.ok(inactiveAssignment);
  assert.deepEqual(inactiveAssignment, { ...priorAssignment, memberStatus: "inactive", updatedAt: inactiveAssignment.updatedAt });
  assert.ok(inactiveAssignment.updatedAt >= priorAssignment.updatedAt);
  assert.deepEqual(await getRows<ContributionRecord>("contributions", context.workspace.id), priorContributions);
  await assert.rejects(updateMember(context.workspace.id, member.id, { status: "active" }), /Total active allocated heads/);
  assert.equal((await getRows<MemberRecord>("members", context.workspace.id)).find(row => row.id === member.id)?.status, "inactive");
  assert.deepEqual((await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).find(row => row.memberId === member.id), inactiveAssignment);
  await updateMember(context.workspace.id, replacement.id, { status: "inactive" });
  await updateMember(context.workspace.id, member.id, { status: "active" });
  const reactivatedAssignment = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).find(row => row.memberId === member.id);
  assert.ok(reactivatedAssignment);
  assert.deepEqual(reactivatedAssignment, { ...priorAssignment, memberStatus: "active", updatedAt: reactivatedAssignment.updatedAt });
  assert.ok(reactivatedAssignment.updatedAt >= inactiveAssignment.updatedAt);
  assert.deepEqual(await getRows<ContributionRecord>("contributions", context.workspace.id), priorContributions);
});

test("reactivation also enforces the member-count limit without resetting an old assignment", async () => {
  const context = await fixture(config => { config.information.maxMembers = 1; config.information.totalAvailableHeads = 5; });
  const original = await addMember(context, "Original");
  await updateMember(context.workspace.id, original.id, { status: "inactive" });
  await addMember(context, "Replacement");
  await assert.rejects(updateMember(context.workspace.id, original.id, { status: "active" }), /maximum of 1 active members/);
});

test("new active fiscal years carry the latest valid tier and allocated heads, excluding inactive members", async () => {
  const context = await fixture();
  const member = await addMember(context, "Carry forward", "gold", 2);
  const inactive = await addMember(context, "Inactive member");
  // Model a saved allocation from before the active-year head lock was introduced.
  // Carryforward must use that FY record, not overwrite it from the profile's two heads.
  const historical = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).find(row => row.memberId === member.id)!;
  await putRecord("memberFiscalYears", { ...historical, tier: "silver", allocatedHeads: 3 });
  await updateMember(context.workspace.id, inactive.id, { status: "inactive" });
  const prior = await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id);
  await closeFiscalYear(context.workspace.id, context.year.id);
  const next = await createFiscalYear(context.workspace.id, {
    name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31", distributionOn: "2022-01-02",
  });
  const assignments = await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id);
  assert.deepEqual(assignments.filter(row => row.fiscalYearId === context.year.id), prior);
  const carried = assignments.filter(row => row.fiscalYearId === next.id);
  assert.equal(carried.length, 1);
  assert.equal(carried[0].memberId, member.id);
  assert.equal(carried[0].tier, "silver");
  assert.equal(carried[0].allocatedHeads, 3);
  assert.equal((await getRows<MemberRecord>("members", context.workspace.id)).find(row => row.id === member.id)?.heads, 2);
  // An inactive member with no current-year row gets a checked assignment on reactivation.
  await updateMember(context.workspace.id, inactive.id, { status: "active" });
  assert.equal((await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).filter(row => row.fiscalYearId === next.id).length, 2);
});

test("invalid carried allocations abort active-year creation completely and can be corrected in a draft", async () => {
  const context = await fixture();
  await addMember(context, "Three heads", "silver", 3);
  await closeFiscalYear(context.workspace.id, context.year.id);
  const input = { name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31", distributionOn: "2022-01-02", tiers: { silver: { maxHeadsPerMember: 2 } } };
  await assert.rejects(createFiscalYear(context.workspace.id, input), /No previous tier and head allocation/);
  assert.equal((await getRows("fiscalYears", context.workspace.id)).length, 1);
  assert.equal((await getRows("tierSettings", context.workspace.id)).length, 3);
  const draft = await createFiscalYear(context.workspace.id, { ...input, activate: false });
  await assert.rejects(activateFiscalYear(context.workspace.id, draft.id), /No previous tier and head allocation/);
  assert.equal((await getRows<FiscalYearRecord>("fiscalYears", context.workspace.id)).find(row => row.id === draft.id)?.status, "draft");
  await updateTierSetting(context.workspace.id, draft.id, "silver", { maxHeadsPerMember: 3 });
  assert.equal((await activateFiscalYear(context.workspace.id, draft.id)).status, "active");
});

test("group tier modes and limits become FY snapshots; configuration locks on activation", async () => {
  const context = await fixture(config => { config.tiers.bronze.loanLimitMode = "custom_amount"; config.tiers.bronze.maximumLoanMinor = 75000; });
  const configuration = await getFiscalYearConfiguration(context.workspace.id, context.year.id);
  assert.equal(configuration.tiers.find(tier => tier.tier === "bronze")?.settings.loanLimitMode, "custom_amount");
  assert.equal(configuration.tiers.find(tier => tier.tier === "bronze")?.settings.maximumLoanMinor, 75000);
  assert.equal(configuration.tiers.find(tier => tier.tier === "bronze")?.settings.maxHeadsPerMember, 2);
  assert.equal(configuration.tiers.find(tier => tier.tier === "bronze")?.settings.loanPolicyVersion, 1);
  await assert.rejects(updateFiscalYear(context.workspace.id, context.year.id, { endsOn: "2021-12-31" }), /locked/);
  await assert.rejects(updateTierSetting(context.workspace.id, context.year.id, "bronze", { maximumLoanMinor: 100000 }), /locked/);
  await closeFiscalYear(context.workspace.id, context.year.id);
  await assert.rejects(activateFiscalYear(context.workspace.id, context.year.id), /cannot be reactivated/);
  await assert.rejects(updateFiscalYear(context.workspace.id, context.year.id, { name: "Changed history" }), /locked/);
});

test("distribution date cannot precede the FY end in create or draft edit, and custom modes validate", async () => {
  const workspace = await createConfiguredWorkspace({ name: "Draft validation" });
  const input = { name: "Draft", startsOn: "2020-01-05", endsOn: "2020-12-31", activate: false };
  await assert.rejects(createFiscalYear(workspace.id, { ...input, distributionOn: "2020-12-30" }), /cannot precede/);
  const draft = await createFiscalYear(workspace.id, { ...input, distributionOn: "2021-01-03" });
  await assert.rejects(updateFiscalYear(workspace.id, draft.id, { endsOn: "2021-01-04" }), /cannot precede/);
  await assert.rejects(updateFiscalYear(workspace.id, draft.id, { distributionOn: "2020-01-05" }), /cannot precede/);
  await assert.rejects(updateTierSetting(workspace.id, draft.id, "bronze", { loanLimitMode: "custom_amount" }), /custom loan limit/);
  const tier = await updateTierSetting(workspace.id, draft.id, "bronze", { loanLimitMode: "custom_amount", maximumLoanMinor: 100000 });
  assert.equal(tier.settings.maximumLoanMinor, 100000);
  await assert.rejects(closeFiscalYear(workspace.id, draft.id), /Only an active/);
  await deleteFiscalYear(workspace.id, draft.id);
  assert.equal((await getRows("fiscalYears", workspace.id)).length, 0);
});

test("FY closure is blocked until actual repayments settle the loan; closed years stay closed", async () => {
  const context = await fixture(config => { config.contributions.amountPerHeadMinor = 50000; });
  const member = await addMember(context, "Borrower");
  await recordWeeklyContribution(context.workspace.id, context.year.id, {
    memberId: member.id, weekStart: "2020-01-05", paidAt: "2020-01-05", amountMinor: 50000,
  });
  const loan = await createLoan(context.workspace.id, context.year.id, member.id, 50000, 1);
  await assert.rejects(closeFiscalYear(context.workspace.id, context.year.id), /Settle all outstanding loans/);
  assert.equal((await getRows<FiscalYearRecord>("fiscalYears", context.workspace.id))[0].status, "active");
  await recordLoanRepayment(context.workspace.id, context.year.id, loan.id, loan.totalDueMinor, localDateKey());
  const closed = await closeFiscalYear(context.workspace.id, context.year.id);
  assert.equal(closed.status, "closed");
  await assert.rejects(activateFiscalYear(context.workspace.id, context.year.id), /cannot be reactivated/);
  const audits = await getRows<AuditLogRecord>("auditLogs", context.workspace.id);
  assert.equal(audits.filter(row => row.action === "fiscal_year.closed").length, 1);
});

test("financial settings keep configured copies aligned before activation and remain locked afterward", async () => {
  const workspace = await createConfiguredWorkspace({ name: "Settings alignment", configuration: createDefaultGroupConfiguration() });
  await updateWorkspaceFinancialSettings(workspace.id, { weeklyContributionPerHeadMinor: 7500, loanMonthlyInterestRatePercent: 3 });
  const settings = (await getRows<WorkspaceSettingsRecord>("workspaceSettings", workspace.id))[0];
  assert.deepEqual(await getWorkspaceFinancialSettings(workspace.id), { weeklyContributionPerHeadMinor: 7500, loanMonthlyInterestRatePercent: 3 });
  const configuration = settings.settings.groupConfiguration as ReturnType<typeof createDefaultGroupConfiguration>;
  assert.equal(configuration.contributions.amountPerHeadMinor, 7500);
  assert.equal(configuration.loans.monthlyInterestRatePercent, 3);
  await createFiscalYear(workspace.id, { name: "FY", startsOn: "2020-01-05", endsOn: "2020-12-31", distributionOn: "2021-01-03" });
  await assert.rejects(updateWorkspaceFinancialSettings(workspace.id, { loanMonthlyInterestRatePercent: 4 }), /locked/);
});

test("legacy configured-only settings use the same rate fallback and draft snapshot promotion preserves custom mode", async () => {
  const configuration = createDefaultGroupConfiguration();
  configuration.contributions.amountPerHeadMinor = 7500;
  configuration.loans.monthlyInterestRatePercent = 3;
  configuration.tiers.bronze.loanLimitMode = "custom_amount";
  configuration.tiers.bronze.maximumLoanMinor = 75000;
  const workspace = await createConfiguredWorkspace({ name: "Legacy settings", configuration });
  const settings = (await getRows<WorkspaceSettingsRecord>("workspaceSettings", workspace.id))[0];
  delete settings.settings.weeklyContributionPerHeadMinor;
  delete settings.settings.loanMonthlyInterestRatePercent;
  await putRecord("workspaceSettings", settings);
  assert.deepEqual(await getWorkspaceFinancialSettings(workspace.id), { weeklyContributionPerHeadMinor: 7500, loanMonthlyInterestRatePercent: 3 });
  await updateWorkspaceFinancialSettings(workspace.id, { loanMonthlyInterestRatePercent: 4 });
  assert.deepEqual(await getWorkspaceFinancialSettings(workspace.id), { weeklyContributionPerHeadMinor: 7500, loanMonthlyInterestRatePercent: 4 });
  const draft = await createFiscalYear(workspace.id, { name: "Draft", startsOn: "2020-01-05", endsOn: "2020-12-31", activate: false });
  const tier = (await getFiscalYearConfiguration(workspace.id, draft.id)).tiers.find(row => row.tier === "bronze")!;
  delete tier.settings.loanPolicyVersion;
  tier.settings.loanLimitMode = "member_contribution";
  delete tier.settings.maximumLoanMinor;
  await putRecord("tierSettings", tier);
  const promoted = await updateTierSetting(workspace.id, draft.id, "bronze", { maxHeadsPerMember: 1 });
  assert.equal(promoted.settings.loanPolicyVersion, 1);
  assert.equal(promoted.settings.loanLimitMode, "custom_amount");
  assert.equal(promoted.settings.maximumLoanMinor, 75000);
});

test("member and lifecycle writes reject foreign workspaces and archived groups", async () => {
  const first = await fixture();
  const second = await fixture();
  const member = await addMember(first, "Scoped member");
  await assert.rejects(updateMember(second.workspace.id, member.id, { status: "inactive" }), /not found/);
  await assert.rejects(assignMemberToFiscalYear(second.workspace.id, first.year.id, member.id, "bronze", 1), /not found/);
  await assert.rejects(closeFiscalYear(second.workspace.id, first.year.id), /not found/);
  await assert.rejects(deleteFiscalYear(second.workspace.id, first.year.id), /not found/);
  await archiveWorkspace(first.workspace.id);
  await assert.rejects(createMember(first.workspace.id, { name: "Archived", heads: 1 }), /archived/);
  await assert.rejects(updateMember(first.workspace.id, member.id, { status: "inactive" }), /archived/);
  await assert.rejects(closeFiscalYear(first.workspace.id, first.year.id), /archived/);
  const workspace = await createConfiguredWorkspace({ name: "Archived draft" });
  const draft = await createFiscalYear(workspace.id, { name: "Draft", startsOn: "2020-01-05", endsOn: "2020-12-31", activate: false });
  await archiveWorkspace(workspace.id);
  await assert.rejects(updateFiscalYear(workspace.id, draft.id, { name: "Changed draft" }), /archived/);
  await assert.rejects(updateTierSetting(workspace.id, draft.id, "bronze", { maxHeadsPerMember: 1 }), /archived/);
  assert.equal((await getRows<FiscalYearRecord>("fiscalYears", workspace.id))[0].name, "Draft");
});
