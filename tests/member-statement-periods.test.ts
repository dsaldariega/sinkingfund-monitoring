import test from "node:test";
import assert from "node:assert/strict";
import { memberStatementPeriods } from "@/lib/member-statement-periods";

test("monthly member statements clip each month to the fiscal-year boundaries", () => {
  const year = { startsOn: "2026-12-13", endsOn: "2027-12-12" };
  const months = memberStatementPeriods(year, "month");
  assert.equal(months.length, 13);
  assert.deepEqual(months[0], { start: "2026-12-13", end: "2026-12-31", label: "December 2026" });
  assert.deepEqual(months[1], { start: "2027-01-01", end: "2027-01-31", label: "January 2027" });
  assert.deepEqual(months[2], { start: "2027-02-01", end: "2027-02-28", label: "February 2027" });
  assert.deepEqual(months[12], { start: "2027-12-01", end: "2027-12-12", label: "December 2027" });
});

test("six-month statements are inclusive, disjoint, and cover the entire FY", () => {
  const year = { startsOn: "2026-12-13", endsOn: "2027-12-12" };
  const periods = memberStatementPeriods(year, "six-months");
  assert.deepEqual(periods, [
    { start: "2026-12-13", end: "2027-06-12", label: "First 6 months" },
    { start: "2027-06-13", end: "2027-12-12", label: "Remaining 6 months" },
  ]);
  assert.deepEqual(memberStatementPeriods(year, "year"), [
    { start: "2026-12-13", end: "2027-12-12", label: "Whole fiscal year" },
  ]);
});

test("February leap-year month is included with its actual last day", () => {
  const periods = memberStatementPeriods({
    startsOn: "2027-12-12", endsOn: "2028-12-10",
  }, "month");
  assert.equal(periods.find((row) => row.label === "February 2028")?.end, "2028-02-29");
});

test("recent member ranges are anchored to today or the closed FY end and never cross fiscal years", () => {
  const year = { startsOn: "2026-12-13", endsOn: "2027-12-12" };
  assert.deepEqual(memberStatementPeriods(year, "last-3-months", "2027-08-31"), [
    { start: "2027-05-31", end: "2027-08-31", label: "Last 3 months" },
  ]);
  assert.deepEqual(memberStatementPeriods(year, "last-6-months", "2027-08-31"), [
    { start: "2027-02-28", end: "2027-08-31", label: "Last 6 months" },
  ]);
  assert.deepEqual(memberStatementPeriods(year, "last-3-months", "2026-12-24"), [
    { start: "2026-12-13", end: "2026-12-24", label: "Last 3 months" },
  ]);
  assert.deepEqual(memberStatementPeriods(year, "last-6-months", "2028-02-01"), [
    { start: "2027-06-12", end: "2027-12-12", label: "Last 6 months" },
  ]);
  assert.deepEqual(memberStatementPeriods(year, "last-3-months", "2026-12-01"), [
    { start: "2026-12-13", end: "2026-12-13", label: "Last 3 months" },
  ]);
});
