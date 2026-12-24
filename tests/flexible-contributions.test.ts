import test from "node:test";
import assert from "node:assert/strict";
import { fixture, addMember, getRows } from "./helpers";
import { type ContributionRecord } from "@/lib/db/indexed-db";
import { getCollectionSummary, getCollectionPeriodNumber, recordContribution, generateCollectionContributions } from "@/lib/db/contributions";
import { getNextHeadChangeDate, planHeadAllocationChange, getAllocatedHeadsAt } from "@/lib/db/head-allocations";
import type { CollectionSchedule } from "@/lib/db/collection-schedule";
import type { MemberFiscalYearRecord } from "@/lib/db/indexed-db";

const cases: { schedule: CollectionSchedule; date: string; invalidDate?: string; ordinal: number }[] = [
  { schedule: { frequency: "daily" }, date: "2020-01-07", ordinal: 3 },
  { schedule: { frequency: "weekly", collectionDay: 5 }, date: "2020-01-17", invalidDate: "2020-01-16", ordinal: 2 },
  { schedule: { frequency: "kinsenas" }, date: "2020-02-29", invalidDate: "2020-02-28", ordinal: 4 },
  { schedule: { frequency: "monthly", collectionDay: 31 }, date: "2020-02-29", invalidDate: "2020-02-28", ordinal: 2 },
];

for (const { schedule, date, invalidDate, ordinal } of cases) {
  test(schedule.frequency + " collection: schedule validation, partial payments and concurrent bulk top-ups", async () => {
    const context = await fixture(configuration => {
      configuration.contributions.frequency = schedule.frequency;
      configuration.contributions.collectionDay = "collectionDay" in schedule ? schedule.collectionDay : 0;
      configuration.contributions.scheduleVersion = 1;
    });
    const { workspace, year } = context;
    assert.deepEqual(year.collectionSchedule, schedule);
    const first = await addMember(context, "Partial payer");
    await addMember(context, "Unpaid member");
    assert.equal(await getCollectionPeriodNumber(workspace.id, year.id, date), ordinal);
    const initial = await getCollectionSummary(workspace.id, year.id, date);
    assert.equal(initial.totalDueMinor, 10000);
    assert.equal(initial.totalPaidMinor, 0);
    if (invalidDate) {
      await assert.rejects(getCollectionSummary(workspace.id, year.id, invalidDate), /schedule/);
      await assert.rejects(recordContribution(workspace.id, year.id, {
        memberId: first.id, weekStart: invalidDate, paidAt: date, amountMinor: 5000,
      }), /schedule/);
      await assert.rejects(generateCollectionContributions(workspace.id, year.id, invalidDate, date), /schedule/);
    }
    await recordContribution(workspace.id, year.id, {
      memberId: first.id, weekStart: date, paidAt: date, amountMinor: 2000,
    });
    await assert.rejects(recordContribution(workspace.id, year.id, {
      memberId: first.id, weekStart: date, paidAt: date, amountMinor: 3001,
    }), /exceeds/);
    const results = await Promise.all([1, 2].map(() =>
      generateCollectionContributions(workspace.id, year.id, date, date)));
    assert.equal(results.reduce((sum, row) => sum + row.totalGeneratedMinor, 0), 8000);
    const summary = await getCollectionSummary(workspace.id, year.id, date);
    assert.equal(summary.totalPaidMinor, 10000);
    assert.equal(summary.totalRemainingMinor, 0);
    const rows = await getRows<ContributionRecord>("contributions", workspace.id);
    assert.equal(rows.length, 3);
    assert.equal(new Set(rows.map(row => row.referenceId)).size, 3);
    assert.ok(rows.every(row => row.weekStart === date));
    assert.equal(await getCollectionPeriodNumber(workspace.id, year.id, date), ordinal);
  });
}

test("Kinsenas head changes preserve earlier dues and take effect on the next scheduled date", async () => {
  const context = await fixture();
  const member = await addMember(context, "Head change");
  const assignment = (await getRows<MemberFiscalYearRecord>("memberFiscalYears", context.workspace.id)).find(row => row.memberId === member.id)!;
  const year = { ...context.year, collectionSchedule: { frequency: "kinsenas" } as const };
  assert.equal(getNextHeadChangeDate(year, "2020-02-15"), "2020-02-29");
  const planned = planHeadAllocationChange({ assignment, fiscalYear: year, requestedHeads: 2, today: "2020-02-15" });
  assert.equal(getAllocatedHeadsAt(planned, "2020-02-15"), 1);
  assert.equal(getAllocatedHeadsAt(planned, "2020-02-29"), 2);
  assert.equal(getAllocatedHeadsAt(assignment, "2020-02-29"), 1);
});
