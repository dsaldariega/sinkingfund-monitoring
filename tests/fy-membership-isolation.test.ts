import test from "node:test";
import assert from "node:assert/strict";
import { fixture, addMember, getRows } from "./helpers";
import { activateFiscalYear, assignMemberToFiscalYear, closeFiscalYear, createFiscalYear } from "@/lib/db/fiscal-years";
import { updateMember, deleteInactiveMember } from "@/lib/db/members";
import { getWeeklyContributionSummary, recordWeeklyContribution } from "@/lib/db/contributions";
import type { MemberFiscalYearRecord } from "@/lib/db/indexed-db";

test("empty enrollment, returning members and closed-year protection preserve independent memberships", async () => {
  const context = await fixture();
  const { workspace, year } = context;
  const member = await addMember(context, "Returning member");
  const unused = await addMember(context, "Former member");
  await updateMember(workspace.id, member.id, { fiscalYearId: year.id, status: "inactive" });
  await closeFiscalYear(workspace.id, year.id);
  const next = await createFiscalYear(workspace.id, {
    name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31", distributionOn: "2022-01-02", memberEnrollment: "empty",
  });
  assert.equal((await getWeeklyContributionSummary(workspace.id, next.id, next.startsOn)).members.length, 0);
  await activateFiscalYear(workspace.id, next.id);
  assert.equal((await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspace.id)).filter(row => row.fiscalYearId === next.id).length, 0);
  await assignMemberToFiscalYear(workspace.id, next.id, member.id, "silver", 2, { enrollOnly: true });
  const enrolled = await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspace.id);
  await assert.rejects(assignMemberToFiscalYear(workspace.id, next.id, member.id, "gold", 2, { enrollOnly: true }), /already enrolled/);
  assert.deepEqual(await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspace.id), enrolled);
  await assert.rejects(updateMember(workspace.id, member.id, { fiscalYearId: year.id, status: "active" }), /active fiscal year/);
  const rows = await getRows<MemberFiscalYearRecord>("memberFiscalYears", workspace.id);
  assert.equal(rows.find(row => row.fiscalYearId === year.id && row.memberId === member.id)?.memberStatus, "inactive");
  assert.equal(rows.find(row => row.fiscalYearId === next.id && row.memberId === member.id)?.memberStatus, "active");
  assert.equal(rows.find(row => row.fiscalYearId === next.id && row.memberId === member.id)?.allocatedHeads, 2);
  assert.equal((await getWeeklyContributionSummary(workspace.id, next.id, next.startsOn)).members.length, 1);
  await recordWeeklyContribution(workspace.id, next.id, { memberId: member.id, weekStart: next.startsOn, paidAt: next.startsOn, amountMinor: 10000 });
  await updateMember(workspace.id, member.id, { fiscalYearId: next.id, status: "inactive" });
  await assert.rejects(deleteInactiveMember(workspace.id, member.id, next.id), /Historical memberships/);
  await assert.rejects(deleteInactiveMember(workspace.id, unused.id, year.id), /Historical memberships/);
});
