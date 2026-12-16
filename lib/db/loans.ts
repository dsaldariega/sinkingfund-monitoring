import type { GroupConfiguration } from "@/lib/db/group-configuration";
import {
  calculateLoanQuote,
  SUPPORTED_LOAN_TERMS,
  type LoanQuote,
} from "@/lib/db/loan-calculations";
import { nextDailyReferenceId } from "@/lib/db/reference-ids";
import {
  openDatabase,
  type FiscalYearRecord,
  type LoanRecord,
  type LoanRepaymentRecord,
  type MemberFiscalYearRecord,
  type MemberRecord,
  type TierSettingRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
  type ContributionRecord,
  type AuditLogRecord,
} from "@/lib/db/indexed-db";

export { calculateLoanQuote, SUPPORTED_LOAN_TERMS };
export type { LoanQuote };

export interface LoanEligibility {
  eligible: boolean;
  reason?: string;
  availableFundMinor: number;
  memberContributionMinor: number;
  totalContributionMinor: number;
  loanLimitMinor: number;
  outstandingLoanId?: string;
}

function now(): string {
  return new Date().toISOString();
}
function makeId(): string {
  return crypto.randomUUID();
}
function validateDate(value: string, label: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error(label + " must use YYYY-MM-DD.");
  const date = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new Error(label + " is invalid.");
}
function money(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(
      label + " must be a positive whole number of minor currency units.",
    );
}
function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("The local database transaction failed."));
    tx.onabort = () =>
      reject(
        tx.error ?? new Error("The local database transaction was aborted."),
      );
  });
}
function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error ?? new Error("Unable to read local financial records."),
      );
  });
}
function roundMinor(value: number): number {
  return Math.round(value);
}

async function loadLoanContext(workspaceId: string, fiscalYearId: string) {
  if (!workspaceId.trim()) throw new Error("Select a workspace first.");
  const db = await openDatabase();
  const tx = db.transaction(
    [
      "workspaces",
      "fiscalYears",
      "members",
      "memberFiscalYears",
      "tierSettings",
      "workspaceSettings",
      "contributions",
      "loans",
      "loanRepayments",
    ],
    "readonly",
  );
  const [
    workspace,
    fiscalYear,
    members,
    assignments,
    tiers,
    settings,
    contributions,
    loans,
    repayments,
  ] = await Promise.all([
    read(tx.objectStore("workspaces").get(workspaceId)),
    read(tx.objectStore("fiscalYears").get(fiscalYearId)),
    read(tx.objectStore("members").index("by-workspace").getAll(workspaceId)),
    read(
      tx
        .objectStore("memberFiscalYears")
        .index("by-workspace")
        .getAll(workspaceId),
    ),
    read(
      tx.objectStore("tierSettings").index("by-workspace").getAll(workspaceId),
    ),
    read(
      tx
        .objectStore("workspaceSettings")
        .index("by-workspace")
        .getAll(workspaceId),
    ),
    read(
      tx.objectStore("contributions").index("by-workspace").getAll(workspaceId),
    ),
    read(tx.objectStore("loans").index("by-workspace").getAll(workspaceId)),
    read(
      tx
        .objectStore("loanRepayments")
        .index("by-workspace")
        .getAll(workspaceId),
    ),
  ]);
  const selectedWorkspace = workspace as WorkspaceRecord | undefined;
  const selectedYear = fiscalYear as FiscalYearRecord | undefined;
  if (!selectedWorkspace || selectedWorkspace.isArchived)
    throw new Error("Workspace was not found or is archived.");
  if (!selectedYear || selectedYear.workspaceId !== workspaceId)
    throw new Error("Fiscal year was not found in this workspace.");
  const yearAssignments = (assignments as MemberFiscalYearRecord[]).filter(
    (item) =>
      item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
  );
  const yearTiers = (tiers as TierSettingRecord[]).filter(
    (item) =>
      item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
  );
  const yearContributions = (contributions as ContributionRecord[]).filter(
    (item) =>
      item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
  );
  const yearLoans = (loans as LoanRecord[]).filter(
    (item) =>
      item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
  );
  const yearRepayments = (repayments as LoanRepaymentRecord[]).filter(
    (item) =>
      item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
  );
  const workspaceSettings =
    (settings as WorkspaceSettingsRecord[]).find(
      (item) => item.workspaceId === workspaceId,
    )?.settings ?? {};
  const groupConfiguration = workspaceSettings.groupConfiguration as
    | GroupConfiguration
    | undefined;
  const monthlyInterestRatePercent = Number(
    workspaceSettings.loanMonthlyInterestRatePercent ??
      groupConfiguration?.loans.monthlyInterestRatePercent ??
      5,
  );
  if (
    !Number.isFinite(monthlyInterestRatePercent) ||
    monthlyInterestRatePercent < 0 ||
    monthlyInterestRatePercent > 100
  ) {
    throw new Error(
      "Workspace loan interest rate must be between 0 and 100 percent per month.",
    );
  }
  const activePrincipalMinor = yearLoans
    .filter((item) => !["paid", "rejected", "cancelled"].includes(item.status))
    .reduce((sum, item) => sum + item.principalMinor, 0);
  const availableFundMinor =
    yearContributions.reduce((sum, item) => sum + item.amountMinor, 0) +
    yearRepayments.reduce((sum, item) => sum + item.amountMinor, 0) -
    activePrincipalMinor;
  return {
    db,
    workspace: selectedWorkspace,
    fiscalYear: selectedYear,
    members: members as MemberRecord[],
    assignments: yearAssignments,
    tiers: yearTiers,
    contributions: yearContributions,
    loans: yearLoans,
    repayments: yearRepayments,
    monthlyInterestRatePercent,
    groupConfiguration,
    availableFundMinor: Math.max(availableFundMinor, 0),
  };
}

export interface LoanPortfolioItem {
  loan: LoanRecord;
  memberName: string;
  paidMinor: number;
  remainingMinor: number;
}

/** Returns the fiscal-year treasury totals using the same fund formula enforced when creating loans. */
export async function getTreasurySnapshot(
  workspaceId: string,
  fiscalYearId: string,
): Promise<{ availableFundMinor: number; totalContributionsMinor: number }> {
  const context = await loadLoanContext(workspaceId, fiscalYearId);
  return {
    availableFundMinor: context.availableFundMinor,
    totalContributionsMinor: context.contributions.reduce(
      (total, item) => total + item.amountMinor,
      0,
    ),
  };
}

/** Lists fiscal-year loans with borrower names and current repayment balances. */
export async function getLoanPortfolio(
  workspaceId: string,
  fiscalYearId: string,
): Promise<LoanPortfolioItem[]> {
  const context = await loadLoanContext(workspaceId, fiscalYearId);
  const members = new Map(
    context.members.map((member) => [member.id, member.name]),
  );
  return context.loans
    .map((loan) => {
      const paidMinor = context.repayments
        .filter((item) => item.loanId === loan.id)
        .reduce((sum, item) => sum + item.amountMinor, 0);
      return {
        loan,
        memberName: members.get(loan.memberId) ?? "Unknown member",
        paidMinor,
        remainingMinor: Math.max(loan.totalDueMinor - paidMinor, 0),
      };
    })
    .sort((a, b) => b.loan.createdAt.localeCompare(a.loan.createdAt));
}

/** Lists repayments for one loan, newest first, after verifying workspace ownership. */
export async function getLoanRepaymentHistory(
  workspaceId: string,
  fiscalYearId: string,
  loanId: string,
): Promise<LoanRepaymentRecord[]> {
  const context = await loadLoanContext(workspaceId, fiscalYearId);
  if (!context.loans.some((loan) => loan.id === loanId))
    throw new Error("Loan was not found in this fiscal year.");
  return context.repayments
    .filter((item) => item.loanId === loanId)
    .sort(
      (a, b) =>
        b.paidAt.localeCompare(a.paidAt) ||
        b.createdAt.localeCompare(a.createdAt),
    );
}

/** Evaluates fiscal-year tier eligibility, existing debt, and the available fund balance. */
export async function checkLoanEligibility(
  workspaceId: string,
  fiscalYearId: string,
  memberId: string,
): Promise<LoanEligibility> {
  const context = await loadLoanContext(workspaceId, fiscalYearId);
  const member = context.members.find(
    (item) => item.id === memberId && item.status === "active",
  );
  const assignment = context.assignments.find(
    (item) => item.memberId === memberId,
  );
  const tier =
    assignment && context.tiers.find((item) => item.tier === assignment.tier);
  const memberContributionMinor = context.contributions
    .filter((item) => item.memberId === memberId)
    .reduce((sum, item) => sum + item.amountMinor, 0);
  const totalContributionMinor = context.contributions.reduce(
    (sum, item) => sum + item.amountMinor,
    0,
  );
  const groupTier = assignment
    ? context.groupConfiguration?.tiers[assignment.tier]
    : undefined;
  const mode = groupTier?.loanLimitMode ?? tier?.settings.loanLimitMode;
  const customLimit = groupTier?.maximumLoanMinor ??
    (Number(tier?.settings.maximumLoanMinor ?? 0) || null);
  const loanLimitMinor =
    mode === "custom_amount"
      ? Number(customLimit ?? 0)
      : mode === "total_contribution" || (!mode && assignment?.tier === "gold")
        ? totalContributionMinor
        : memberContributionMinor;
  const outstandingLoan = context.loans.find(
    (item) =>
      item.memberId === memberId &&
      !["paid", "rejected", "cancelled"].includes(item.status),
  );
  let reason: string | undefined;
  if (context.fiscalYear.status !== "active")
    reason = "The fiscal year is not active.";
  else if (!member) reason = "Active member was not found in this workspace.";
  else if (!assignment || !tier)
    reason = "Member has no tier assignment for this fiscal year.";
  else if (
    tier.settings.enabled === false ||
    tier.settings.loanEligible === false ||
    groupTier?.enabled === false ||
    groupTier?.loanEligible === false
  )
    reason = "The member's assigned tier is not eligible for loans.";
  else if (outstandingLoan)
    reason = "The member already has an outstanding loan (" + (outstandingLoan.referenceId ?? outstandingLoan.id) + ").";
  return {
    eligible: !reason,
    ...(reason ? { reason } : {}),
    availableFundMinor: context.availableFundMinor,
    memberContributionMinor,
    totalContributionMinor,
    loanLimitMinor,
    ...(outstandingLoan ? { outstandingLoanId: outstandingLoan.referenceId ?? outstandingLoan.id } : {}),
  };
}

/** Creates a loan and audit event together after validating the current fund and tier rules. */
export async function createLoan(
  workspaceId: string,
  fiscalYearId: string,
  memberId: string,
  principalMinor: number,
  termMonths: number,
): Promise<LoanRecord> {
  const context = await loadLoanContext(workspaceId, fiscalYearId);
  if (context.fiscalYear.status !== "active")
    throw new Error("Loans can only be created in the active fiscal year.");
  const member = context.members.find(
    (item) => item.id === memberId && item.status === "active",
  );
  if (!member)
    throw new Error("Active borrower was not found in this workspace.");
  const assignment = context.assignments.find(
    (item) => item.memberId === memberId,
  );
  const tier =
    assignment && context.tiers.find((item) => item.tier === assignment.tier);
  if (
    !assignment ||
    !tier ||
    tier.settings.enabled === false ||
    tier.settings.loanEligible === false ||
    context.groupConfiguration?.tiers[assignment.tier]?.enabled === false ||
    context.groupConfiguration?.tiers[assignment.tier]?.loanEligible === false
  ) {
    throw new Error("The member's fiscal-year tier is not eligible for loans.");
  }
  const groupLoanPolicy = context.groupConfiguration?.loans;
  if (groupLoanPolicy) {
    if (principalMinor < groupLoanPolicy.minimumLoanMinor) {
      throw new Error("The loan amount is below this group's minimum.");
    }
    if (
      groupLoanPolicy.maximumLoanMinor !== null &&
      principalMinor > groupLoanPolicy.maximumLoanMinor
    ) {
      throw new Error("The loan amount is above this group's maximum.");
    }
    if (!groupLoanPolicy.repaymentTermsMonths.includes(termMonths)) {
      throw new Error("This repayment term is not allowed by the group.");
    }
  }
  const quote = calculateLoanQuote(
    principalMinor,
    termMonths,
    context.monthlyInterestRatePercent,
  );
  const timestamp = now();
  const loan: LoanRecord = {
    id: makeId(),
    workspaceId,
    fiscalYearId,
    memberId,
    principalMinor: quote.principalMinor,
    interestMinor: quote.interestMinor,
    totalDueMinor: quote.totalDueMinor,
    currency: context.workspace.currency,
    termMonths,
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const audit: AuditLogRecord = {
    id: makeId(),
    workspaceId,
    fiscalYearId,
    action: "loan.created",
    entityType: "loan",
    entityId: loan.id,
    details: {
      memberId,
      memberName: member.name,
      referenceId: loan.referenceId ?? null,
      principalMinor,
      interestMinor: quote.interestMinor,
      totalDueMinor: quote.totalDueMinor,
      termMonths,
      currency: context.workspace.currency,
    },
    occurredAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  // Serialize fund checks with contribution and repayment writes. This prevents
  // two administrators/tabs from spending the same available balance.
  const tx = context.db.transaction(
    ["contributions", "loans", "loanRepayments", "auditLogs"],
    "readwrite",
  );
  const done = transactionDone(tx);
  const contributionsRequest = tx
    .objectStore("contributions")
    .index("by-workspace")
    .getAll(workspaceId);
  const loansRequest = tx
    .objectStore("loans")
    .index("by-workspace")
    .getAll(workspaceId);
  const repaymentsRequest = tx
    .objectStore("loanRepayments")
    .index("by-workspace")
    .getAll(workspaceId);
  let failureMessage: string | undefined;
  let ready = 0;
  const apply = () => {
    ready += 1;
    if (ready !== 3) return;
    const contributions = (
      contributionsRequest.result as ContributionRecord[]
    ).filter(
      (item) =>
        item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
    );
    const allLoans = loansRequest.result as LoanRecord[];
    const loanDate = new Date(timestamp);
    const localTransactionDate = [
      loanDate.getFullYear(),
      String(loanDate.getMonth() + 1).padStart(2, "0"),
      String(loanDate.getDate()).padStart(2, "0"),
    ].join("-");
    loan.referenceId = nextDailyReferenceId("LN", localTransactionDate, allLoans);
    audit.details.referenceId = loan.referenceId;
    const loans = allLoans.filter(
      (item) =>
        item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
    );
    const repayments = (
      repaymentsRequest.result as LoanRepaymentRecord[]
    ).filter(
      (item) =>
        item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId,
    );
    if (
      loans.some(
        (item) =>
          item.memberId === memberId &&
          !["paid", "rejected", "cancelled"].includes(item.status),
      )
    ) {
      failureMessage = "This member already has an outstanding loan.";
      tx.abort();
      return;
    }
    const memberContributionMinor = contributions
      .filter((item) => item.memberId === memberId)
      .reduce((sum, item) => sum + item.amountMinor, 0);
    const totalContributionMinor = contributions.reduce(
      (sum, item) => sum + item.amountMinor,
      0,
    );
    const groupTier = context.groupConfiguration?.tiers[assignment.tier];
    const mode = groupTier?.loanLimitMode ?? tier.settings.loanLimitMode;
    const customLimit =
      groupTier?.maximumLoanMinor ??
      (Number(tier.settings.maximumLoanMinor ?? 0) || null);
    const loanLimitMinor =
      mode === "custom_amount"
        ? Number(customLimit ?? 0)
        : mode === "total_contribution" || (!mode && assignment.tier === "gold")
          ? totalContributionMinor
          : memberContributionMinor;
    if (principalMinor > loanLimitMinor) {
      failureMessage =
        "Loan amount exceeds this member's fiscal-year tier limit of " +
        loanLimitMinor +
        ".";
      tx.abort();
      return;
    }
    const activePrincipalMinor = loans
      .filter(
        (item) => !["paid", "rejected", "cancelled"].includes(item.status),
      )
      .reduce((sum, item) => sum + item.principalMinor, 0);
    const availableFundMinor =
      contributions.reduce((sum, item) => sum + item.amountMinor, 0) +
      repayments.reduce((sum, item) => sum + item.amountMinor, 0) -
      activePrincipalMinor;
    if (principalMinor > Math.max(availableFundMinor, 0)) {
      failureMessage =
        "Loan amount exceeds the available sinking fund balance of " +
        Math.max(availableFundMinor, 0) +
        ".";
      tx.abort();
      return;
    }
    tx.objectStore("loans").add(loan);
    tx.objectStore("auditLogs").add(audit);
  };
  contributionsRequest.onsuccess = apply;
  loansRequest.onsuccess = apply;
  repaymentsRequest.onsuccess = apply;
  contributionsRequest.onerror = () => {
    failureMessage = "Unable to read contributions.";
    tx.abort();
  };
  loansRequest.onerror = () => {
    failureMessage = "Unable to read loans.";
    tx.abort();
  };
  repaymentsRequest.onerror = () => {
    failureMessage = "Unable to read repayments.";
    tx.abort();
  };
  try {
    await done;
  } catch (error) {
    if (failureMessage) throw new Error(failureMessage);
    throw error;
  }
  return loan;
}

/** Records a repayment; the loan becomes paid when cumulative repayments reach its total due. */
export async function recordLoanRepayment(
  workspaceId: string,
  fiscalYearId: string,
  loanId: string,
  amountMinor: number,
  paidAt: string,
  reference?: string,
): Promise<LoanRepaymentRecord> {
  money(amountMinor, "Repayment amount");
  validateDate(paidAt, "Payment date");
  if (paidAt > new Date().toISOString().slice(0, 10))
    throw new Error("Payment date cannot be in the future.");
  const context = await loadLoanContext(workspaceId, fiscalYearId);
  if (context.fiscalYear.status !== "active")
    throw new Error(
      "Repayments can only be recorded in the active fiscal year.",
    );
  const initialLoan = context.loans.find(
    (item) => item.id === loanId && item.status === "active",
  );
  if (!initialLoan)
    throw new Error("Active loan was not found in this fiscal year.");
  const timestamp = now();
  const repayment: LoanRepaymentRecord = {
    id: makeId(),
    workspaceId,
    fiscalYearId,
    loanId,
    memberId: initialLoan.memberId,
    amountMinor,
    currency: initialLoan.currency,
    paidAt,
    ...(reference?.trim() ? { reference: reference.trim().slice(0, 160) } : {}),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const tx = context.db.transaction(
    ["loans", "loanRepayments", "auditLogs"],
    "readwrite",
  );
  const done = transactionDone(tx);
  const loanRequest = tx.objectStore("loans").get(loanId);
  const repaymentsRequest = tx
    .objectStore("loanRepayments")
    .index("by-loan")
    .getAll([workspaceId, loanId]);
  let failureMessage: string | undefined;
  let ready = 0;
  const apply = () => {
    ready += 1;
    if (ready !== 2) return;
    const currentLoan = loanRequest.result as LoanRecord | undefined;
    if (
      !currentLoan ||
      currentLoan.workspaceId !== workspaceId ||
      currentLoan.fiscalYearId !== fiscalYearId ||
      currentLoan.status !== "active"
    ) {
      failureMessage = "Active loan was not found in this fiscal year.";
      tx.abort();
      return;
    }
    const paid = (repaymentsRequest.result as LoanRepaymentRecord[])
      .filter(
        (item) =>
          item.workspaceId === workspaceId &&
          item.fiscalYearId === fiscalYearId &&
          item.loanId === loanId,
      )
      .reduce((sum, item) => sum + item.amountMinor, 0);
    const remaining = Math.max(currentLoan.totalDueMinor - paid, 0);
    if (amountMinor > remaining) {
      failureMessage =
        "Repayment exceeds the remaining loan balance of " + remaining + ".";
      tx.abort();
      return;
    }
    const monthlyDue = roundMinor(
      currentLoan.totalDueMinor / currentLoan.termMonths,
    );
    if (amountMinor < Math.min(monthlyDue, remaining)) {
      failureMessage =
        "Repayment must be at least the monthly due of " +
        Math.min(monthlyDue, remaining) +
        ".";
      tx.abort();
      return;
    }
    const updatedLoan: LoanRecord = {
      ...currentLoan,
      status:
        paid + amountMinor >= currentLoan.totalDueMinor ? "paid" : "active",
      updatedAt: timestamp,
    };
    const audit: AuditLogRecord = {
      id: makeId(),
      workspaceId,
      fiscalYearId,
      action: "loan.repayment_recorded",
      entityType: "loan",
      entityId: loanId,
      details: {
        repaymentId: repayment.id,
        memberId: currentLoan.memberId,
        amountMinor,
        currency: currentLoan.currency,
        remainingMinor: Math.max(
          currentLoan.totalDueMinor - paid - amountMinor,
          0,
        ),
        status: updatedLoan.status,
      },
      occurredAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    tx.objectStore("loanRepayments").add(repayment);
    tx.objectStore("loans").put(updatedLoan);
    tx.objectStore("auditLogs").add(audit);
  };
  loanRequest.onsuccess = apply;
  repaymentsRequest.onsuccess = apply;
  loanRequest.onerror = () => {
    failureMessage = "Unable to read the loan.";
    tx.abort();
  };
  repaymentsRequest.onerror = () => {
    failureMessage = "Unable to read loan repayments.";
    tx.abort();
  };
  try {
    await done;
  } catch (error) {
    if (failureMessage) throw new Error(failureMessage);
    throw error;
  }
  return repayment;
}
