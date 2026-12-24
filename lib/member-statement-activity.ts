import type { MemberStatementSnapshot } from "@/lib/db/member-statements";
import type { LoanRecord } from "@/lib/db/indexed-db";
import type { MemberStatementPeriod } from "@/lib/member-statement-periods";
import { localDateKey, sumMinor } from "@/lib/db/financial-rules";

/** The loan reference contains the original local issue date, independent of
 * the timezone in which a backup is later viewed. Legacy loans use their timestamp. */
export function loanIssueDate(loan: Pick<LoanRecord, "referenceId" | "createdAt">): string {
  const match = /^LN-(\d{4})(\d{2})(\d{2})-\d{5}$/.exec(loan.referenceId ?? "");
  if (match) {
    const key = match[1] + "-" + match[2] + "-" + match[3];
    const date = new Date(key + "T00:00:00.000Z");
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key) return key;
  }
  return localDateKey(new Date(loan.createdAt));
}

type Records = Pick<MemberStatementSnapshot, "loans" | "repayments" | "contributions">;

/** Entire FY means the complete assigned ledger, including legacy or late-settlement
 * records outside calendar boundaries. Narrow filters use payment/issue dates.
 * The FY balance always reflects every saved repayment, matching the loan ledger. */
export function memberStatementActivity(records: Records, period: MemberStatementPeriod, asOf: string, entireYear: boolean) {
  const issued = records.loans.filter(loan => loan.status === "active" || loan.status === "paid");
  const inRange = (date: string) => entireYear || (date >= period.start && date <= asOf);
  const contributions = records.contributions.filter(row => inRange(row.paidAt.slice(0, 10)))
    .sort((a, b) => a.paidAt.localeCompare(b.paidAt));
  const repayments = records.repayments.filter(row => inRange(row.paidAt.slice(0, 10)))
    .sort((a, b) => a.paidAt.localeCompare(b.paidAt));
  const loansIssued = issued.filter(loan => inRange(loanIssueDate(loan)))
    .sort((a, b) => loanIssueDate(a).localeCompare(loanIssueDate(b)));
  const allPaid = new Map<string, number>();
  const paidThrough = new Map<string, number>();
  for (const row of records.repayments) {
    allPaid.set(row.loanId, sumMinor([allPaid.get(row.loanId) ?? 0, row.amountMinor]));
    if (row.paidAt.slice(0, 10) <= asOf) {
      paidThrough.set(row.loanId, sumMinor([paidThrough.get(row.loanId) ?? 0, row.amountMinor]));
    }
  }
  const balance = (loan: LoanRecord, paid: Map<string, number>) =>
    Math.max(0, loan.totalDueMinor - (paid.get(loan.id) ?? 0));
  const loanBalance = (loan: LoanRecord) => balance(loan, entireYear ? allPaid : paidThrough);
  const fyOutstanding = sumMinor(issued.map(loan => balance(loan, allPaid)));
  const outstandingAsOfEnd = entireYear ? fyOutstanding :
    sumMinor(issued.filter(loan => loanIssueDate(loan) <= asOf).map(loan => balance(loan, paidThrough)));
  const outsideFyDates = entireYear && (
    records.contributions.some(row => row.paidAt.slice(0, 10) < period.start || row.paidAt.slice(0, 10) > period.end) ||
    records.repayments.some(row => row.paidAt.slice(0, 10) < period.start || row.paidAt.slice(0, 10) > period.end) ||
    issued.some(loan => loanIssueDate(loan) < period.start || loanIssueDate(loan) > period.end)
  );
  return { contributions, repayments, loansIssued, loanBalance, fyOutstanding, outstandingAsOfEnd, outsideFyDates };
}
