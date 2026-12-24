import type { FiscalYearRecord } from "@/lib/db/indexed-db";

export type MemberStatementScope = "month" | "six-months" | "year" | "last-3-months" | "last-6-months";
export type MemberStatementPeriod = {
  start: string;
  end: string;
  label: string;
};
type FiscalYearDates = Pick<FiscalYearRecord, "startsOn" | "endsOn">;

function dateAt(value: string) {
  return new Date(value + "T00:00:00.000Z");
}
function dateKey(value: Date) {
  return value.toISOString().slice(0, 10);
}
function nextMonths(value: string, count: number): string {
  const valueDate = dateAt(value);
  const day = valueDate.getUTCDate();
  valueDate.setUTCDate(1);
  valueDate.setUTCMonth(valueDate.getUTCMonth() + count);
  const lastDay = new Date(Date.UTC(
    valueDate.getUTCFullYear(), valueDate.getUTCMonth() + 1, 0,
  )).getUTCDate();
  valueDate.setUTCDate(Math.min(day, lastDay));
  return dateKey(valueDate);
}
function dayBefore(value: string) {
  const result = dateAt(value);
  result.setUTCDate(result.getUTCDate() - 1);
  return dateKey(result);
}

/** Date windows are inclusive and always bounded by the selected fiscal year. */
export function memberStatementPeriods(
  year: FiscalYearDates,
  scope: MemberStatementScope,
  today?: string,
): MemberStatementPeriod[] {
  if (year.endsOn < year.startsOn) throw new Error("Invalid fiscal-year dates.");
  if (scope === "year") {
    return [{ start: year.startsOn, end: year.endsOn, label: "Whole fiscal year" }];
  }
  if (scope === "last-3-months" || scope === "last-6-months") {
    // Active years end the rolling window today; closed years end at FY end.
    // Use calendar-month subtraction (clamp month-end) and inclusive dates.
    const now = today ?? dateKey(new Date());
    const end = now < year.startsOn ? year.startsOn : now > year.endsOn ? year.endsOn : now;
    const months = scope === "last-3-months" ? 3 : 6;
    const candidate = nextMonths(end, -months);
    return [{
      start: candidate < year.startsOn ? year.startsOn : candidate,
      end,
      label: "Last " + months + " months",
    }];
  }
  if (scope === "six-months") {
    const secondHalfStart = nextMonths(year.startsOn, 6);
    if (secondHalfStart > year.endsOn) {
      return [{ start: year.startsOn, end: year.endsOn, label: "Fiscal-year period" }];
    }
    return [
      { start: year.startsOn, end: dayBefore(secondHalfStart), label: "First 6 months" },
      { start: secondHalfStart, end: year.endsOn, label: "Remaining 6 months" },
    ];
  }
  const windows: MemberStatementPeriod[] = [];
  const fiscalStart = dateAt(year.startsOn);
  let currentYear = fiscalStart.getUTCFullYear();
  let currentMonth = fiscalStart.getUTCMonth();
  while (true) {
    const monthStart = dateKey(new Date(Date.UTC(currentYear, currentMonth, 1)));
    if (monthStart > year.endsOn) break;
    const monthEnd = dateKey(new Date(Date.UTC(currentYear, currentMonth + 1, 0)));
    windows.push({
      start: monthStart < year.startsOn ? year.startsOn : monthStart,
      end: monthEnd > year.endsOn ? year.endsOn : monthEnd,
      label: dateAt(monthStart).toLocaleDateString("en-PH", {
        month: "long", year: "numeric", timeZone: "UTC",
      }),
    });
    currentMonth += 1;
    if (currentMonth === 12) { currentMonth = 0; currentYear += 1; }
    if (windows.length > 36) throw new Error("Fiscal year exceeds supported statement length.");
  }
  return windows;
}
