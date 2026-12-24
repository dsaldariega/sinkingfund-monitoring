import test from "node:test";
import assert from "node:assert/strict";
import { buildSampleWorkspaceRecords, type SampleWorkspaceScenario } from "@/lib/db/sample-workspace";
import { isCollectionDate, listCollectionDates, resolveCollectionSchedule, type CollectionSchedule } from "@/lib/db/collection-schedule";
import { validateWorkspaceBackup } from "@/lib/db/workspace-backup";
import type { ContributionRecord, FiscalYearRecord, LoanRecord, MemberRecord } from "@/lib/db/indexed-db";

const cases: Array<{ scenario: SampleWorkspaceScenario; schedule: CollectionSchedule }> = [
  { scenario: "daily-collections", schedule: { frequency: "daily" } },
  { scenario: "friday-collections", schedule: { frequency: "weekly", collectionDay: 5 } },
  { scenario: "kinsenas-collections", schedule: { frequency: "kinsenas" } },
  { scenario: "monthly-collections", schedule: { frequency: "monthly", collectionDay: 31 } },
];

for (const { scenario, schedule } of cases) {
  test(scenario + " seeds valid, isolated scheduled contributions and loans", () => {
    const sample = buildSampleWorkspaceRecords(scenario, [], new Date(2028, 1, 29, 12));
    const [year] = sample.records.fiscalYears as FiscalYearRecord[];
    const contributions = sample.records.contributions as ContributionRecord[];
    const loans = sample.records.loans as LoanRecord[];
    const members = sample.records.members as MemberRecord[];
    assert.equal(sample.workspace.isSample, true);
    assert.equal(members.length, 120);
    assert.deepEqual(resolveCollectionSchedule(year), schedule);
    assert.ok(contributions.length > 0);
    assert.ok(loans.length > 0);
    assert.ok(contributions.every(row =>
      row.workspaceId === sample.workspace.id && row.fiscalYearId === year.id &&
      isCollectionDate(schedule, row.weekStart) &&
      row.weekStart >= year.startsOn && row.weekStart <= "2028-02-29" &&
      row.paidAt >= year.startsOn && row.paidAt <= "2028-02-29"));
    const actualDates = [...new Set(contributions.map(row => row.weekStart))].sort();
    assert.deepEqual(actualDates, listCollectionDates({ startsOn: year.startsOn, endsOn: "2028-02-29" }, schedule).slice(-30));
    if (schedule.frequency === "monthly" || schedule.frequency === "kinsenas") {
      assert.ok(actualDates.includes("2028-02-29"));
    }
    assert.equal(validateWorkspaceBackup(sample).version, 1);
  });
}
