import { financialTransaction } from "@/lib/db/financial-transaction";
import { calculateSinkingFundDistribution } from "@/lib/db/distributions";
import { safeMinor, sumMinor } from "@/lib/db/financial-rules";
import type { ContributionRecord, FiscalYearRecord, LoanRecord, LoanRepaymentRecord, MemberFiscalYearRecord } from "@/lib/db/indexed-db";

export interface MemberStatementSnapshot {
  memberId: string;
  memberName: string;
  groupName: string;
  fiscalYear: FiscalYearRecord;
  memberStatus: "active" | "inactive";
  assignment?: MemberFiscalYearRecord;
  contributions: ContributionRecord[];
  loans: LoanRecord[];
  repayments: LoanRepaymentRecord[];
  totalFiscalYearContributionsMinor: number;
  estimatedFiscalYearEarningsMinor: number;
  estimatedFiscalYearPayoutMinor: number;
  payoutRecordedAt?: string;
  realizedFiscalYearInterestMinor: number;
}

/** A read-only, workspace- and FY-scoped snapshot; never writes financial records. */
export async function getMemberStatementSnapshot(
  workspaceId: string,
  fiscalYearId: string,
  memberId: string,
): Promise<MemberStatementSnapshot> {
  return financialTransaction(workspaceId, fiscalYearId, "readonly", (context) => {
    const member = context.members.find((row) =>
      row.id === memberId && row.workspaceId === workspaceId,
    );
    if (!member) throw new Error("Member was not found in this group.");
    const assignment = context.assignments.find((row) => row.memberId === memberId);
    const contributions = context.contributions.filter((row) => row.memberId === memberId);
    const loans = context.loans.filter((row) => row.memberId === memberId);
    const loanIds = new Set(loans.map((row) => row.id));
    const repayments = context.repayments.filter((row) =>
      row.memberId === memberId && loanIds.has(row.loanId),
    );
    const preview = calculateSinkingFundDistribution({
      group: context.workspace,
      year: context.fiscalYear,
      members: context.members,
      contributions: context.contributions,
      loans: context.loans,
      repayments: context.repayments,
      distributions: context.distributions,
    });
    const line = preview.lines.find((row) => row.memberId === memberId);
    for (const row of contributions) safeMinor(row.amountMinor, "Contribution");
    for (const row of repayments) safeMinor(row.amountMinor, "Repayment");
    return {
      memberId,
      memberName: member.name,
      groupName: context.workspace.name,
      fiscalYear: context.fiscalYear,
      memberStatus: assignment?.memberStatus ?? member.status,
      ...(assignment ? { assignment } : {}),
      contributions,
      loans,
      repayments,
      totalFiscalYearContributionsMinor: line?.contributionMinor ?? sumMinor(contributions.map((row) => row.amountMinor)),
      estimatedFiscalYearEarningsMinor: line?.earningsShareMinor ?? 0,
      estimatedFiscalYearPayoutMinor: line?.totalMinor ?? 0,
      ...(line?.paidAt ? { payoutRecordedAt: line.paidAt } : {}),
      realizedFiscalYearInterestMinor: preview.realizedLoanInterestMinor,
    };
  });
}
