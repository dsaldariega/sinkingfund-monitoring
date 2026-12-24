import test from "node:test";
import assert from "node:assert/strict";
import { fixture, addMember, getRows } from "./helpers";
import { closeFiscalYear, createFiscalYear, getFiscalYearConfiguration } from "@/lib/db/fiscal-years";
import { updateMember } from "@/lib/db/members";
import { recordWeeklyContribution } from "@/lib/db/contributions";
import { getMemberStatementSnapshot } from "@/lib/db/member-statements";
import { exportWorkspaceBackup, restoreWorkspaceBackup, validateWorkspaceBackup } from "@/lib/db/workspace-backup";
import type { MemberFiscalYearRecord, ContributionRecord } from "@/lib/db/indexed-db";

test("legacy v1 backup without FY status or enrollment fields restores and retains financial history", async () => {
  const context = await fixture();
  const { workspace, year } = context;
  const first = await addMember(context, "Legacy active");
  const second = await addMember(context, "Legacy inactive");
  await recordWeeklyContribution(workspace.id, year.id, {
    memberId: first.id, weekStart: year.startsOn, paidAt: year.startsOn, amountMinor: 5000,
  });
  await updateMember(workspace.id, second.id, { status: "inactive", fiscalYearId: year.id });
  const original = await exportWorkspaceBackup(workspace.id);
  const legacy = structuredClone(original);
  for (const row of (legacy.records.memberFiscalYears ?? []) as MemberFiscalYearRecord[]) delete row.memberStatus;
  for (const row of (legacy.records.fiscalYears ?? []) as Array<{ memberEnrollment?: string }>) delete row.memberEnrollment;
  assert.equal(validateWorkspaceBackup(legacy).version, 1);
  await restoreWorkspaceBackup(legacy, { expectedWorkspaceExists: true });
  assert.equal((await getMemberStatementSnapshot(workspace.id, year.id, second.id)).memberStatus, "inactive");
  assert.equal((await getMemberStatementSnapshot(workspace.id, year.id, first.id)).totalFiscalYearContributionsMinor, 5000);
  await closeFiscalYear(workspace.id, year.id);
  const closedRows = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspace.id)).filter(row => row.fiscalYearId === year.id);
  assert.equal(closedRows.find(row => row.memberId === first.id)?.memberStatus, "active");
  assert.equal(closedRows.find(row => row.memberId === second.id)?.memberStatus, "inactive");
  const next = await createFiscalYear(workspace.id, {
    name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31", distributionOn: "2022-01-02", memberEnrollment: "carry-over",
  });
  const config = await getFiscalYearConfiguration(workspace.id, next.id);
  assert.deepEqual(config.assignments.map(row => row.memberId), [first.id]);
  await updateMember(workspace.id, first.id, { status: "inactive", fiscalYearId: next.id });
  assert.equal((await getMemberStatementSnapshot(workspace.id, year.id, first.id)).memberStatus, "active");
  assert.equal((await getMemberStatementSnapshot(workspace.id, next.id, first.id)).memberStatus, "inactive");
  const after = await exportWorkspaceBackup(workspace.id);
  assert.deepEqual(after.records.contributions, original.records.contributions);
  assert.equal((await getRows<ContributionRecord>("contributions", workspace.id)).length, 1);
  await restoreWorkspaceBackup(after, { expectedWorkspaceExists: true });
  assert.equal((await getMemberStatementSnapshot(workspace.id, year.id, first.id)).totalFiscalYearContributionsMinor, 5000);
});
