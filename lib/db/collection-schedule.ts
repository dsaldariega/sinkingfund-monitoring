/**
 * Calendar-only contribution schedule primitives for the v1.3.0 rollout.
 * A collection date is the stable obligation key, not the actual payment date.
 * Use UTC calendar arithmetic to avoid DST and local timezone shifts.
 */
export type CollectionSchedule =
  | { frequency: "daily" }
  | { frequency: "weekly"; collectionDay: number }
  | { frequency: "kinsenas" }
  | { frequency: "monthly"; collectionDay: number };

export type CollectionPeriodBounds = { startsOn: string; endsOn: string };
export const LEGACY_COLLECTION_SCHEDULE: Readonly<CollectionSchedule> = Object.freeze({
  frequency: "weekly", collectionDay: 0,
});

function calendarDate(value: string): Date {
  const date = new Date(value + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value) {
    throw new Error("Collection dates must be valid YYYY-MM-DD calendar dates.");
  }
  return date;
}

function key(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function checkedBounds(bounds: CollectionPeriodBounds) {
  const start = calendarDate(bounds.startsOn);
  const end = calendarDate(bounds.endsOn);
  if (end < start) throw new Error("Invalid fiscal-year date range.");
  return { start, end };
}

/** Validate persisted or user-entered schedule values without silently coercing them. */
export function validateCollectionSchedule(value: unknown): CollectionSchedule {
  if (!value || typeof value !== "object") throw new Error("Choose a contribution schedule.");
  const schedule = value as Record<string, unknown>;
  if (schedule.frequency === "daily" || schedule.frequency === "kinsenas") {
    return { frequency: schedule.frequency };
  }
  if (schedule.frequency === "weekly" || schedule.frequency === "monthly") {
    const day = schedule.collectionDay;
    const min = schedule.frequency === "weekly" ? 0 : 1;
    const max = schedule.frequency === "weekly" ? 6 : 31;
    if (typeof day !== "number" || !Number.isInteger(day) || day < min || day > max) {
      throw new Error(schedule.frequency === "weekly"
        ? "Choose a weekday from 0 (Sunday) to 6 (Saturday)."
        : "Choose a monthly collection day from 1 to 31.");
    }
    return { frequency: schedule.frequency, collectionDay: day };
  }
  throw new Error("Unsupported contribution schedule.");
}

/** Legacy FYs remain Sunday-based regardless of historical setup preferences. */
export function resolveCollectionSchedule(year: { collectionSchedule?: CollectionSchedule }): CollectionSchedule {
  return validateCollectionSchedule(year.collectionSchedule === undefined ? LEGACY_COLLECTION_SCHEDULE : year.collectionSchedule);
}

/** Temporary rollout gate: non-Sunday schedules can be saved in drafts,
 * but must not become operational before every financial path is migrated. */
export function assertCollectionScheduleOperational(schedule: CollectionSchedule): void {
  const policy = validateCollectionSchedule(schedule);
  if (policy.frequency !== "weekly" || policy.collectionDay !== 0) {
    throw new Error("This collection schedule can be saved as a draft, but activation requires the flexible contribution engine.");
  }
}

function matches(schedule: CollectionSchedule, date: Date): boolean {
  const day = date.getUTCDate();
  const lastDay = new Date(date.getTime());
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  switch (schedule.frequency) {
    case "daily": return true;
    case "weekly": return date.getUTCDay() === schedule.collectionDay;
    case "kinsenas": return day === 15 || day === Math.min(30, lastDay.getUTCDate());
    case "monthly": return day === Math.min(schedule.collectionDay, lastDay.getUTCDate());
  }
}

export function isCollectionDate(schedule: CollectionSchedule, date: string): boolean {
  return matches(validateCollectionSchedule(schedule), calendarDate(date));
}

/** Keep the existing Sunday error for legacy users and tests. */
export function assertScheduledCollectionDate(schedule: CollectionSchedule, date: string): void {
  if (isCollectionDate(schedule, date)) return;
  throw new Error(schedule.frequency === "weekly" && schedule.collectionDay === 0
    ? "Choose a Sunday collection week."
    : "Choose a date matching the selected fiscal-year collection schedule.");
}

/** Include only actual scheduled dates within the selected fiscal year. */
export function listCollectionDates(bounds: CollectionPeriodBounds, schedule: CollectionSchedule): string[] {
  const { start, end } = checkedBounds(bounds);
  const policy = validateCollectionSchedule(schedule);
  const result: string[] = [];
  // Real fiscal years are annual. Bound iteration even for imported records.
  const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  if (days > 3660) throw new Error("Collection schedule exceeds the supported date range.");
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(start.getTime() + offset * 86400000);
    if (matches(policy, date)) result.push(key(date));
  }
  return result;
}

/** Latest scheduled date at or before the reference; use first upcoming date
 * for a newly started year. Undefined when the FY contains no collection dates. */
export function selectCollectionDate(bounds: CollectionPeriodBounds, schedule: CollectionSchedule, reference: string): string | undefined {
  calendarDate(reference);
  const dates = listCollectionDates(bounds, schedule);
  for (let index = dates.length - 1; index >= 0; index -= 1) {
    if (dates[index] <= reference) return dates[index];
  }
  return dates[0];
}

/** Strictly future collection date, preserving already effective obligations.
 * Keep the FY baseline intact when an administrator changes heads before FY start. */
export function nextCollectionDate(bounds: CollectionPeriodBounds, schedule: CollectionSchedule, after: string): string | undefined {
  calendarDate(after);
  const cutoff = after > bounds.startsOn ? after : bounds.startsOn;
  return listCollectionDates(bounds, schedule).find(date => date > cutoff);
}

/** Scheduled period ordinal, independent of whether any member has paid. */
export function collectionPeriodNumber(bounds: CollectionPeriodBounds, schedule: CollectionSchedule, date: string): number | undefined {
  calendarDate(date);
  const index = listCollectionDates(bounds, schedule).indexOf(date);
  return index < 0 ? undefined : index + 1;
}

export function collectionScheduleLabel(schedule: CollectionSchedule): string {
  const policy = validateCollectionSchedule(schedule);
  switch (policy.frequency) {
    case "daily": return "Daily";
    case "weekly": return "Weekly (" + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][policy.collectionDay] + ")";
    case "kinsenas": return "Kinsenas (15th and 30th)";
    case "monthly": return "Monthly (day " + policy.collectionDay + ")";
  }
}
