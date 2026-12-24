import test from "node:test";
import assert from "node:assert/strict";
import { fixture, addMember, getRows } from "./helpers";
import { activateFiscalYear, closeFiscalYear, createFiscalYear, updateFiscalYear } from "@/lib/db/fiscal-years";
import { resolveCollectionSchedule } from "@/lib/db/collection-schedule";
import { exportWorkspaceBackup, restoreWorkspaceBackup, validateWorkspaceBackup } from "@/lib/db/workspace-backup";
import { recordWeeklyContribution } from "@/lib/db/contributions";
import type { FiscalYearRecord } from "@/lib/db/indexed-db";

test("legacy preferences never silently change actual collection schedules", async () => {
  const { workspace, year } = await fixture(configuration => {
    configuration.contributions.frequency = "monthly";
    configuration.contributions.collectionDay = 30;
  });
  assert.deepEqual(year.collectionSchedule, { frequency: "weekly", collectionDay: 0 });
  const backup = await exportWorkspaceBackup(workspace.id);
  for (const row of backup.records.fiscalYears as FiscalYearRecord[]) delete row.collectionSchedule;
  assert.equal(validateWorkspaceBackup(backup).version, 1);
  await restoreWorkspaceBackup(backup, { expectedWorkspaceExists: true });
  const restored = (await getRows<FiscalYearRecord>("fiscalYears", workspace.id))[0];
  assert.deepEqual(resolveCollectionSchedule(restored), { frequency: "weekly", collectionDay: 0 });
  assert.equal(restored.collectionSchedule, undefined);
});

test("draft schedule changes round-trip in backup; activated schedules stay locked", async () => {
  const context = await fixture();
  const { workspace, year } = context;
  const member = await addMember(context, "Weekly member");
  await recordWeeklyContribution(workspace.id, year.id, {
    memberId: member.id, weekStart: year.startsOn, paidAt: year.startsOn, amountMinor: 5000,
  });
  await assert.rejects(updateFiscalYear(workspace.id, year.id, {
    collectionSchedule: { frequency: "kinsenas" },
  }), /locked/);
  await closeFiscalYear(workspace.id, year.id);
  const input = { name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31", memberEnrollment: "empty" as const };
  await assert.rejects(createFiscalYear(workspace.id, { ...input, startsOn: "2021-01-03", endsOn: "2021-01-04", collectionSchedule: { frequency: "kinsenas" } }), /at least one scheduled collection/);
  const draft = await createFiscalYear(workspace.id, {
    ...input, activate: false, collectionSchedule: { frequency: "kinsenas" },
  });
  assert.deepEqual(draft.collectionSchedule, { frequency: "kinsenas" });
  await assert.rejects(updateFiscalYear(workspace.id, draft.id, {
    collectionSchedule: { frequency: "monthly", collectionDay: 32 },
  }), /1 to 31/);
  const updated = await updateFiscalYear(workspace.id, draft.id, {
    collectionSchedule: { frequency: "monthly", collectionDay: 30 },
  });
  assert.deepEqual(updated.collectionSchedule, { frequency: "monthly", collectionDay: 30 });
  const backup = await exportWorkspaceBackup(workspace.id);
  const invalid = structuredClone(backup);
  const invalidDraft = (invalid.records.fiscalYears as FiscalYearRecord[]).find(row => row.id === draft.id)!;
  invalidDraft.collectionSchedule = { frequency: "weekly", collectionDay: 7 };
  assert.throws(() => validateWorkspaceBackup(invalid), /weekday/);
  await restoreWorkspaceBackup(backup, { expectedWorkspaceExists: true });
  const active = await activateFiscalYear(workspace.id, draft.id);
  assert.deepEqual(active.collectionSchedule, { frequency: "monthly", collectionDay: 30 });
  assert.equal(active.status, "active");
  const after = await exportWorkspaceBackup(workspace.id);
  assert.deepEqual(after.records.contributions, backup.records.contributions);
  await assert.rejects(updateFiscalYear(workspace.id, draft.id, { collectionSchedule: { frequency: "daily" } }), /locked/);
});

test("new explicit setup preference becomes first FY schedule and later FY inherits it", async () => {
  const { workspace, year } = await fixture(configuration => {
    configuration.contributions.frequency = "kinsenas";
    configuration.contributions.collectionDay = 0;
    configuration.contributions.scheduleVersion = 1;
  });
  assert.deepEqual(year.collectionSchedule, { frequency: "kinsenas" });
  await closeFiscalYear(workspace.id, year.id);
  const next = await createFiscalYear(workspace.id, { name: "FY 2021", startsOn: "2021-01-03", endsOn: "2021-12-31" });
  assert.deepEqual(next.collectionSchedule, { frequency: "kinsenas" });
  assert.equal(validateWorkspaceBackup(await exportWorkspaceBackup(workspace.id)).version, 1);
});
