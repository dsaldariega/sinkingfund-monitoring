import test from "node:test";
import assert from "node:assert/strict";
import { collectionPeriodNumber, collectionScheduleLabel, isCollectionDate, listCollectionDates, nextCollectionDate, resolveCollectionSchedule, selectCollectionDate, validateCollectionSchedule } from "@/lib/db/collection-schedule";

test("legacy fiscal years keep their Sunday schedule; other weekdays are explicit", () => {
  const bounds = { startsOn: "2026-12-13", endsOn: "2026-12-31" };
  assert.deepEqual(listCollectionDates(bounds, resolveCollectionSchedule({})), ["2026-12-13", "2026-12-20", "2026-12-27"]);
  assert.deepEqual(listCollectionDates(bounds, { frequency: "weekly", collectionDay: 5 }), ["2026-12-18", "2026-12-25"]);
});

test("daily collection dates include every calendar day and leap day", () => {
  assert.deepEqual(listCollectionDates({ startsOn: "2028-02-28", endsOn: "2028-03-01" }, { frequency: "daily" }), ["2028-02-28", "2028-02-29", "2028-03-01"]);
});

test("Kinsenas uses the 15th and 30th with February month-end adjustment", () => {
  const schedule = { frequency: "kinsenas" } as const;
  assert.deepEqual(listCollectionDates({ startsOn: "2027-01-01", endsOn: "2027-03-31" }, schedule),
    ["2027-01-15", "2027-01-30", "2027-02-15", "2027-02-28", "2027-03-15", "2027-03-30"]);
  assert.deepEqual(listCollectionDates({ startsOn: "2028-02-01", endsOn: "2028-02-29" }, schedule), ["2028-02-15", "2028-02-29"]);
  assert.equal(isCollectionDate(schedule, "2027-01-31"), false);
  assert.equal(isCollectionDate(schedule, "2027-02-28"), true);
  assert.equal(collectionScheduleLabel(schedule), "Kinsenas (15th and 30th)");
});

test("monthly collection day remains anchored when a month is shorter", () => {
  assert.deepEqual(listCollectionDates({ startsOn: "2028-01-01", endsOn: "2028-04-30" }, { frequency: "monthly", collectionDay: 31 }),
    ["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"]);
  assert.deepEqual(listCollectionDates({ startsOn: "2027-01-01", endsOn: "2027-03-31" }, { frequency: "monthly", collectionDay: 30 }),
    ["2027-01-30", "2027-02-28", "2027-03-30"]);
});

test("collection windows are clipped to the fiscal year and number unpaid dates consistently", () => {
  const schedule = { frequency: "kinsenas" } as const;
  const bounds = { startsOn: "2027-01-16", endsOn: "2027-03-15" };
  assert.deepEqual(listCollectionDates(bounds, schedule), ["2027-01-30", "2027-02-15", "2027-02-28", "2027-03-15"]);
  assert.equal(collectionPeriodNumber(bounds, schedule, "2027-02-28"), 3);
  assert.equal(collectionPeriodNumber(bounds, schedule, "2027-02-20"), undefined);
  assert.equal(selectCollectionDate(bounds, schedule, "2027-01-16"), "2027-01-30");
  assert.equal(selectCollectionDate(bounds, schedule, "2027-03-01"), "2027-02-28");
  assert.equal(selectCollectionDate(bounds, schedule, "2027-04-01"), "2027-03-15");
  assert.equal(nextCollectionDate(bounds, schedule, "2027-02-15"), "2027-02-28");
  assert.equal(nextCollectionDate(bounds, schedule, "2027-03-15"), undefined);
});

test("short fiscal-year windows may contain no scheduled date", () => {
  const bounds = { startsOn: "2027-01-16", endsOn: "2027-01-20" };
  const schedule = { frequency: "kinsenas" } as const;
  assert.deepEqual(listCollectionDates(bounds, schedule), []);
  assert.equal(selectCollectionDate(bounds, schedule, "2027-01-19"), undefined);
  assert.equal(nextCollectionDate(bounds, schedule, "2027-01-19"), undefined);
});

test("invalid schedule choices and impossible dates are rejected", () => {
  for (const value of [null, {}, { frequency: "biweekly" }, { frequency: "weekly", collectionDay: 7 }, { frequency: "weekly", collectionDay: "0" }, { frequency: "monthly", collectionDay: 0 }, { frequency: "monthly", collectionDay: 32 }]) {
    assert.throws(() => validateCollectionSchedule(value));
  }
  assert.throws(() => isCollectionDate({ frequency: "daily" }, "2027-02-29"), /calendar dates/);
  assert.throws(() => listCollectionDates({ startsOn: "2027-02-01", endsOn: "2027-01-01" }, { frequency: "daily" }), /Invalid fiscal-year/);
});
