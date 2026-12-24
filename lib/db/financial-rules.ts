import type { GroupConfiguration, GroupTierPolicy } from "@/lib/db/group-configuration";
import type { RecordContributionInput } from "@/lib/db/contributions";
import type {
  AuditLogRecord, ContributionRecord, FiscalYearRecord, LoanRecord,
  LoanRepaymentRecord, MemberFiscalYearRecord, MemberRecord,
  SinkingFundDistributionRecord, TierSettingRecord, WorkspaceRecord,
} from "@/lib/db/indexed-db";
import { calculateLoanQuote, monthlyLoanDueMinor } from "@/lib/db/loan-calculations";
import { nextDailyReferenceId } from "@/lib/db/reference-ids";
import { getAllocatedHeadsAt } from "@/lib/db/head-allocations";
import { assertScheduledCollectionDate, resolveCollectionSchedule } from "@/lib/db/collection-schedule";

/** The same scoped financial snapshot is used by real writes and demo seeding. */
export interface FinancialContext {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord;
  members: MemberRecord[];
  assignments: MemberFiscalYearRecord[];
  tiers: TierSettingRecord[];
  settings: Record<string, unknown>;
  contributions: ContributionRecord[];
  loans: LoanRecord[];
  repayments: LoanRepaymentRecord[];
  distributions: SinkingFundDistributionRecord[];
  allContributions?: ContributionRecord[];
  allLoans?: LoanRecord[];
}

export interface LoanEligibility {
  eligible: boolean;
  reason?: string;
  availableFundMinor: number;
  memberContributionMinor: number;
  totalContributionMinor: number;
  loanLimitMinor: number;
  outstandingLoanId?: string;
}

export function localDateKey(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

export function validateCalendarDate(value: string, label: string): void {
  const date = new Date(value + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value) {
    throw new Error(label + " must be a valid date in YYYY-MM-DD format.");
  }
}

export function safeMinor(value: number, label: string, positive = false): number {
  if (!Number.isSafeInteger(value) || value < 0 || (positive && value === 0)) {
    throw new Error(label + " must be a " + (positive ? "positive" : "nonnegative") +
      " safe whole number of centavos.");
  }
  return value;
}

export function sumMinor(values: number[], label = "Financial total"): number {
  let total = 0;
  for (const value of values) {
    safeMinor(value, label);
    if (value > Number.MAX_SAFE_INTEGER - total) throw new Error(label + " exceeds the supported centavo range.");
    total += value;
  }
  return total;
}

export function financialPolicy(context: Pick<FinancialContext, "settings">) {
  const group = context.settings.groupConfiguration as GroupConfiguration | undefined;
  const perHeadMinor = Number(context.settings.weeklyContributionPerHeadMinor ??
    group?.contributions.amountPerHeadMinor ?? 5000);
  safeMinor(perHeadMinor, "Contribution per head", true);
  const monthlyInterestRatePercent = Number(context.settings.loanMonthlyInterestRatePercent ??
    group?.loans.monthlyInterestRatePercent ?? 5);
  return { group, perHeadMinor, monthlyInterestRatePercent,
    allowPartialPayments: group?.contributions.allowPartialPayments !== false };
}

/** Existing years retain their former group-first rules; new snapshots are explicit. */
export function effectiveTierLoanPolicy(settings: Record<string, unknown> | undefined,
  groupTier: GroupTierPolicy | undefined, tierName = "bronze") {
  const snapshot = settings?.loanPolicyVersion === 1;
  return {
    loanLimitMode: (snapshot ? settings?.loanLimitMode ?? groupTier?.loanLimitMode :
      groupTier?.loanLimitMode ?? settings?.loanLimitMode) ??
      (tierName === "gold" ? "total_contribution" : "member_contribution"),
    maximumLoanMinor: (snapshot ? settings?.maximumLoanMinor ?? groupTier?.maximumLoanMinor :
      groupTier?.maximumLoanMinor ?? settings?.maximumLoanMinor) ?? null,
  };
}

function assertActive(context: FinancialContext): void {
  if (context.workspace.isArchived) throw new Error("Workspace was not found or is archived.");
  if (context.fiscalYear.workspaceId !== context.workspace.id) {
    throw new Error("Fiscal year was not found in this workspace.");
  }
  if (context.fiscalYear.status !== "active") {
    throw new Error("Financial transactions can only be recorded in the active fiscal year.");
  }
}

/** Actual cash: collections + repayments - all disbursed principal - payouts. */
export function calculateTreasuryBalance(context: FinancialContext): number {
  const incoming = BigInt(sumMinor(context.contributions.map(row => row.amountMinor))) +
    BigInt(sumMinor(context.repayments.map(row => row.amountMinor)));
  const outgoing = BigInt(sumMinor(context.loans
    .filter(loan => loan.status === "active" || loan.status === "paid")
    .map(loan => loan.principalMinor))) +
    BigInt(sumMinor(context.distributions.map(row => row.totalMinor)));
  const result = Number(incoming - outgoing);
  if (!Number.isSafeInteger(result)) throw new Error("Treasury balance exceeds the supported centavo range.");
  return result;
}

/** Reject a proposed write before it can create totals that reads/backups cannot represent. */
function validateFinancialTotals(context: FinancialContext): void {
  const contributions = sumMinor(context.contributions.map(row => row.amountMinor));
  sumMinor(context.repayments.map(row => row.amountMinor));
  const issued = context.loans.filter(loan => loan.status === "active" || loan.status === "paid");
  sumMinor(issued.map(loan => loan.principalMinor));
  sumMinor(issued.map(loan => loan.totalDueMinor));
  const interest = sumMinor(issued.map(loan => loan.interestMinor));
  sumMinor([contributions, interest], "Contributions and loan earnings");
  sumMinor(context.distributions.map(row => row.totalMinor));
  calculateTreasuryBalance(context);
}

export function getLoanEligibility(context: FinancialContext, memberId: string): LoanEligibility {
  const { group } = financialPolicy(context);
  const member = context.members.find(row => row.id === memberId && row.status === "active");
  const assignment = context.assignments.find(row => row.memberId === memberId);
  const tier = assignment && context.tiers.find(row => row.tier === assignment.tier);
  const groupTier = assignment && group?.tiers[assignment.tier];
  const memberContributionMinor = sumMinor(context.contributions
    .filter(row => row.memberId === memberId).map(row => row.amountMinor));
  const totalContributionMinor = sumMinor(context.contributions.map(row => row.amountMinor));
  const tierPolicy = effectiveTierLoanPolicy(tier?.settings, groupTier, assignment?.tier);
  const mode = tierPolicy.loanLimitMode;
  const configuredCaps = [tier?.settings.maximumLoanMinor, groupTier?.maximumLoanMinor,
    group?.loans.maximumLoanMinor].filter((value): value is number => typeof value === "number");
  configuredCaps.forEach(value => safeMinor(value, "Loan limit"));
  const customLimit = tierPolicy.maximumLoanMinor;
  const baseLimit = mode === "custom_amount" ? Number(customLimit ?? 0) :
    mode === "total_contribution" ? totalContributionMinor : memberContributionMinor;
  safeMinor(baseLimit, "Loan limit");
  const loanLimitMinor = Math.min(baseLimit, ...configuredCaps);
  const outstandingLoan = context.loans.find(row => row.memberId === memberId &&
    !["paid", "rejected", "cancelled"].includes(row.status));
  let reason: string | undefined;
  if (context.workspace.isArchived) reason = "The group is archived.";
  else if (context.fiscalYear.status !== "active") reason = "The fiscal year is not active.";
  else if (!member) reason = "Active member was not found in this workspace.";
  else if (!assignment || !tier) reason = "Member has no tier assignment for this fiscal year.";
  else if (tier.settings.enabled === false || tier.settings.loanEligible === false ||
    groupTier?.enabled === false || groupTier?.loanEligible === false) {
    reason = "The member's assigned tier is not eligible for loans.";
  } else if (outstandingLoan) {
    reason = "The member already has an outstanding loan (" +
      (outstandingLoan.referenceId ?? outstandingLoan.id) + ").";
  }
  return { eligible: !reason, ...(reason ? { reason } : {}),
    availableFundMinor: Math.max(calculateTreasuryBalance(context), 0),
    memberContributionMinor, totalContributionMinor, loanLimitMinor,
    ...(outstandingLoan ? { outstandingLoanId: outstandingLoan.referenceId ?? outstandingLoan.id } : {}) };
}

function auditRecord(context: FinancialContext, timestamp: string, action: string,
  entityType: string, entityId: string, details: Record<string, unknown>): AuditLogRecord {
  return { id: crypto.randomUUID(), workspaceId: context.workspace.id, fiscalYearId: context.fiscalYear.id,
    action, entityType, entityId, details, occurredAt: timestamp, createdAt: timestamp, updatedAt: timestamp };
}

export function validateContributionDates(context: FinancialContext, weekStart: string,
  paidAt: string, today = localDateKey()): void {
  validateCalendarDate(weekStart, "Collection date");
  validateCalendarDate(paidAt, "Payment date");
  assertScheduledCollectionDate(resolveCollectionSchedule(context.fiscalYear), weekStart);
  const { startsOn, endsOn } = context.fiscalYear;
  if (weekStart < startsOn || weekStart > endsOn || paidAt < startsOn || paidAt > endsOn) {
    throw new Error("Collection date and payment date must be within the selected fiscal year.");
  }
  if (paidAt > today) throw new Error("Payment date cannot be in the future.");
}

export function contributionBalance(context: FinancialContext, memberId: string, weekStart: string) {
  const assignment = context.assignments.find(row => row.memberId === memberId);
  if (!assignment) throw new Error("Member has no allocation in this fiscal year.");
  const dueMinor = safeMinor(getAllocatedHeadsAt(assignment, weekStart) * financialPolicy(context).perHeadMinor,
    "Contribution due");
  const paidMinor = sumMinor(context.contributions
    .filter(row => row.memberId === memberId && row.weekStart === weekStart).map(row => row.amountMinor));
  return { dueMinor, paidMinor, remainingMinor: Math.max(dueMinor - paidMinor, 0) };
}

export function prepareContribution(context: FinancialContext, input: RecordContributionInput,
  timestamp: string, today = localDateKey()): { record: ContributionRecord; audit: AuditLogRecord } {
  assertActive(context);
  validateContributionDates(context, input.weekStart, input.paidAt, today);
  safeMinor(input.amountMinor, "Contribution amount", true);
  const member = context.members.find(row => row.id === input.memberId && row.status === "active");
  if (!member) throw new Error("Active member was not found in this workspace.");
  const { remainingMinor } = contributionBalance(context, member.id, input.weekStart);
  if (input.amountMinor > remainingMinor) {
    throw new Error("Amount exceeds the remaining contribution for this collection period. Refresh the summary and try again.");
  }
  if (!financialPolicy(context).allowPartialPayments && input.amountMinor !== remainingMinor) {
    throw new Error("Partial contributions are disabled for this group. Pay the full remaining balance for this collection period.");
  }
  const record: ContributionRecord = { id: crypto.randomUUID(),
    referenceId: nextDailyReferenceId("CP", input.paidAt, context.allContributions ?? context.contributions),
    workspaceId: context.workspace.id, fiscalYearId: context.fiscalYear.id, memberId: member.id,
    weekStart: input.weekStart, amountMinor: input.amountMinor, currency: context.workspace.currency,
    paidAt: input.paidAt, ...(input.reference?.trim() ? { reference: input.reference.trim().slice(0, 160) } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim().slice(0, 500) } : {}),
    createdAt: timestamp, updatedAt: timestamp };
  validateFinancialTotals({ ...context, contributions: [...context.contributions, record] });
  return { record, audit: auditRecord(context, timestamp, "contribution.recorded", "contribution", record.id,
    { memberId: member.id, memberName: member.name, weekStart: input.weekStart, amountMinor: input.amountMinor,
      currency: record.currency, reference: record.reference ?? null, referenceId: record.referenceId }) };
}

export function prepareLoan(context: FinancialContext, memberId: string, principalMinor: number,
  termMonths: number, timestamp: string): { loan: LoanRecord; audit: AuditLogRecord } {
  assertActive(context);
  const eligibility = getLoanEligibility(context, memberId);
  if (!eligibility.eligible) throw new Error(eligibility.reason);
  const policy = financialPolicy(context);
  if (policy.group) {
    if (principalMinor < policy.group.loans.minimumLoanMinor) throw new Error("The loan amount is below this group's minimum.");
    if (policy.group.loans.maximumLoanMinor !== null && principalMinor > policy.group.loans.maximumLoanMinor) {
      throw new Error("The loan amount is above this group's maximum.");
    }
    if (!policy.group.loans.repaymentTermsMonths.includes(termMonths)) {
      throw new Error("This repayment term is not allowed by the group.");
    }
  }
  const quote = calculateLoanQuote(principalMinor, termMonths, policy.monthlyInterestRatePercent);
  if (principalMinor > eligibility.loanLimitMinor) throw new Error("Loan amount exceeds this member's fiscal-year tier limit of " + eligibility.loanLimitMinor + ".");
  if (principalMinor > eligibility.availableFundMinor) throw new Error("Loan amount exceeds the available sinking fund balance of " + eligibility.availableFundMinor + ".");
  const loan: LoanRecord = { id: crypto.randomUUID(), workspaceId: context.workspace.id,
    fiscalYearId: context.fiscalYear.id, memberId,
    referenceId: nextDailyReferenceId("LN", localDateKey(new Date(timestamp)), context.allLoans ?? context.loans),
    principalMinor: quote.principalMinor, interestMinor: quote.interestMinor, totalDueMinor: quote.totalDueMinor,
    currency: context.workspace.currency, termMonths, status: "active", createdAt: timestamp, updatedAt: timestamp };
  validateFinancialTotals({ ...context, loans: [...context.loans, loan] });
  return { loan, audit: auditRecord(context, timestamp, "loan.created", "loan", loan.id,
    { memberId, memberName: context.members.find(row => row.id === memberId)!.name,
      referenceId: loan.referenceId, principalMinor, interestMinor: loan.interestMinor,
      totalDueMinor: loan.totalDueMinor, termMonths, currency: loan.currency }) };
}

export function prepareRepayment(context: FinancialContext, loanId: string, amountMinor: number,
  paidAt: string, reference: string | undefined, timestamp: string, today = localDateKey()):
  { repayment: LoanRepaymentRecord; loan: LoanRecord; audit: AuditLogRecord } {
  assertActive(context);
  safeMinor(amountMinor, "Repayment amount", true);
  validateCalendarDate(paidAt, "Payment date");
  if (paidAt > today) throw new Error("Payment date cannot be in the future.");
  const currentLoan = context.loans.find(row => row.id === loanId && row.status === "active");
  if (!currentLoan) throw new Error("Active loan was not found in this fiscal year.");
  const paid = sumMinor(context.repayments.filter(row => row.loanId === loanId).map(row => row.amountMinor));
  const remaining = Math.max(currentLoan.totalDueMinor - paid, 0);
  if (amountMinor > remaining) throw new Error("Repayment exceeds the remaining loan balance of " + remaining + ".");
  const minimum = Math.min(monthlyLoanDueMinor(currentLoan.totalDueMinor, currentLoan.termMonths), remaining);
  if (amountMinor < minimum) throw new Error("Repayment must be at least the monthly due of " + minimum + ".");
  const repayment: LoanRepaymentRecord = { id: crypto.randomUUID(), workspaceId: context.workspace.id,
    fiscalYearId: context.fiscalYear.id, loanId, memberId: currentLoan.memberId, amountMinor,
    currency: currentLoan.currency, paidAt, ...(reference?.trim() ? { reference: reference.trim().slice(0, 160) } : {}),
    createdAt: timestamp, updatedAt: timestamp };
  const loan: LoanRecord = { ...currentLoan, status: amountMinor === remaining ? "paid" : "active", updatedAt: timestamp };
  validateFinancialTotals({ ...context, repayments: [...context.repayments, repayment],
    loans: context.loans.map(row => row.id === loan.id ? loan : row) });
  return { repayment, loan, audit: auditRecord(context, timestamp, "loan.repayment_recorded", "loan", loanId,
    { repaymentId: repayment.id, memberId: loan.memberId, amountMinor, currency: loan.currency,
      remainingMinor: remaining - amountMinor, status: loan.status }) };
}
