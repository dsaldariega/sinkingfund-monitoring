import test from "node:test";
import assert from "node:assert/strict";
import { contributionPaymentTiming } from "@/lib/member-payment-timeliness";

test("statement highlights are strictly based on collection date and paid-on date", () => {
  const due = "2026-12-13";
  assert.deepEqual(contributionPaymentTiming(due, "2026-12-12"), {
    timing: "on-time", daysLate: -1, label: "Early",
  });
  assert.equal(contributionPaymentTiming(due, due).label, "On time");
  assert.equal(contributionPaymentTiming(due, "2026-12-14").timing, "late");
  assert.equal(contributionPaymentTiming(due, "2026-12-15").label, "2 days late");
  assert.equal(contributionPaymentTiming(due, "2026-12-16").timing, "late");
  assert.equal(contributionPaymentTiming(due, "2026-12-17").timing, "very-late");
});
test("date differences work across month and leap-year boundaries", () => {
  assert.equal(contributionPaymentTiming("2028-02-28", "2028-03-02").daysLate, 3);
  assert.equal(contributionPaymentTiming("2027-12-31", "2028-01-04").timing, "very-late");
  assert.throws(() => contributionPaymentTiming("2027-02-30", "2027-03-01"), /Invalid payment date/);
});
