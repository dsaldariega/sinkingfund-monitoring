import { calculateLoanQuote, SUPPORTED_LOAN_TERMS, type LoanQuote } from "@/lib/db/loan-calculations";
import { financialTransaction } from "@/lib/db/financial-transaction";
import {
  calculateTreasuryBalance, getLoanEligibility, prepareLoan, prepareRepayment, safeMinor, sumMinor,
  type LoanEligibility, type FinancialContext,
} from "@/lib/db/financial-rules";
import type { LoanRecord, LoanRepaymentRecord } from "@/lib/db/indexed-db";

export { calculateLoanQuote, SUPPORTED_LOAN_TERMS };
export type { LoanQuote, LoanEligibility };

export interface LoanPortfolioItem {
  loan: LoanRecord;
  memberName: string;
  paidMinor: number;
  remainingMinor: number;
}

function loanPortfolioFromContext(context: FinancialContext): LoanPortfolioItem[] {
  const members = new Map(context.members.map(member => [member.id, member.name]));
  const paidByLoan = new Map<string, number>();
  const loanIds = new Set(context.loans.map(loan => loan.id));
  for (const repayment of context.repayments) {
    if (!loanIds.has(repayment.loanId)) continue;
    const amount = safeMinor(repayment.amountMinor, "Financial total");
    const previous = paidByLoan.get(repayment.loanId) ?? 0;
    if (amount > Number.MAX_SAFE_INTEGER - previous) throw new Error("Financial total exceeds the supported centavo range.");
    paidByLoan.set(repayment.loanId, previous + amount);
  }
  return context.loans.map(loan => {
    const paidMinor = paidByLoan.get(loan.id) ?? 0;
    return { loan, memberName: members.get(loan.memberId) ?? "Unknown member", paidMinor,
      remainingMinor: Math.max(loan.totalDueMinor - paidMinor, 0) };
  }).sort((a, b) => b.loan.createdAt.localeCompare(a.loan.createdAt));
}

function treasuryFromContext(context: FinancialContext) {
  return {
    availableFundMinor: calculateTreasuryBalance(context),
    totalContributionsMinor: sumMinor(context.contributions.map(row => row.amountMinor)),
  };
}

/** Reuses one read-only IndexedDB transaction for the two shared dashboard views. */
export async function getTreasuryAndLoanPortfolio(workspaceId: string, fiscalYearId: string) {
  return financialTransaction(workspaceId, fiscalYearId, "readonly", context => ({
    treasury: treasuryFromContext(context),
    portfolio: loanPortfolioFromContext(context),
  }));
}

/** Actual FY cash, including settled principal and recorded distribution payouts. */
export async function getTreasurySnapshot(workspaceId: string, fiscalYearId: string):
  Promise<{ availableFundMinor: number; totalContributionsMinor: number }> {
  return financialTransaction(workspaceId, fiscalYearId, "readonly", treasuryFromContext);
}

/** Lists the stored loan calculation snapshots and current repayment balances. */
export async function getLoanPortfolio(workspaceId: string, fiscalYearId: string): Promise<LoanPortfolioItem[]> {
  return financialTransaction(workspaceId, fiscalYearId, "readonly", loanPortfolioFromContext);
}

export async function getLoanRepaymentHistory(workspaceId: string, fiscalYearId: string,
  loanId: string): Promise<LoanRepaymentRecord[]> {
  return financialTransaction(workspaceId, fiscalYearId, "readonly", context => {
    if (!context.loans.some(loan => loan.id === loanId)) throw new Error("Loan was not found in this fiscal year.");
    return context.repayments.filter(row => row.loanId === loanId)
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.createdAt.localeCompare(a.createdAt));
  });
}

export async function checkLoanEligibility(workspaceId: string, fiscalYearId: string,
  memberId: string): Promise<LoanEligibility> {
  return financialTransaction(workspaceId, fiscalYearId, "readonly", context => getLoanEligibility(context, memberId));
}

/** Lifecycle, membership, policy and available cash are checked inside the write transaction. */
export async function createLoan(workspaceId: string, fiscalYearId: string, memberId: string,
  principalMinor: number, termMonths: number): Promise<LoanRecord> {
  return financialTransaction(workspaceId, fiscalYearId, "readwrite", (context, tx) => {
    const { loan, audit } = prepareLoan(context, memberId, principalMinor, termMonths, new Date().toISOString());
    tx.objectStore("loans").add(loan);
    tx.objectStore("auditLogs").add(audit);
    return loan;
  });
}

/** Stored totalDueMinor remains authoritative; repayments never recalculate historical interest. */
export async function recordLoanRepayment(workspaceId: string, fiscalYearId: string,
  loanId: string, amountMinor: number, paidAt: string, reference?: string): Promise<LoanRepaymentRecord> {
  return financialTransaction(workspaceId, fiscalYearId, "readwrite", (context, tx) => {
    const { repayment, loan, audit } = prepareRepayment(context, loanId, amountMinor,
      paidAt, reference, new Date().toISOString());
    tx.objectStore("loanRepayments").add(repayment);
    tx.objectStore("loans").put(loan);
    tx.objectStore("auditLogs").add(audit);
    return repayment;
  });
}
