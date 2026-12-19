import {
  openDatabase,
  type AuditLogRecord,
  type ContributionRecord,
  type FiscalYearRecord,
  type LoanRecord,
  type LoanRepaymentRecord,
  type MemberRecord,
  type SinkingFundDistributionRecord,
  type WorkspaceRecord,
} from "@/lib/db/indexed-db";
import { localDateKey } from "@/lib/db/financial-rules";

export interface DistributionLine {
  memberId: string;
  memberName: string;
  contributionMinor: number;
  earningsShareMinor: number;
  totalMinor: number;
  paidAt?: string;
}

export interface DistributionPreview {
  fiscalYear: FiscalYearRecord;
  distributionOn: string | null;
  totalContributionsMinor: number;
  realizedLoanInterestMinor: number;
  totalDistributionMinor: number;
  lines: DistributionLine[];
  alreadyDistributed: boolean;
  outstandingLoans: number;
  eligibleToDistribute: boolean;
  unavailableReason?: string;
}

export interface DistributionContext {
  group: WorkspaceRecord;
  year: FiscalYearRecord;
  members: MemberRecord[];
  contributions: ContributionRecord[];
  loans: LoanRecord[];
  repayments: LoanRepaymentRecord[];
  distributions: SinkingFundDistributionRecord[];
}

const DATA_STORES = [
  "workspaces", "fiscalYears", "members", "contributions", "loans",
  "loanRepayments", "distributions",
] as const;
const today = localDateKey;

function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to read distribution records."));
  });
}

function done(tx: IDBTransaction, failure: () => Error | undefined = () => undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(failure() ?? tx.error ?? new Error("The distribution transaction failed."));
    tx.onabort = () => reject(failure() ?? tx.error ?? new Error("The distribution transaction was cancelled."));
  });
}

function minor(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("Distribution amounts must be non-negative safe integer centavos.");
  }
  return value;
}

function sumMinor(values: number[]): number {
  return values.reduce((sum, value) => minor(sum + minor(value)), 0);
}

/** Exact largest-remainder allocation; products never pass through floating-point math. */
export function allocateContributionWeightedInterest(
  total: number,
  weights: Array<{ memberId: string; weight: number }>,
): Map<string, number> {
  minor(total);
  const denominator = BigInt(sumMinor(weights.map((item) => item.weight)));
  if (total === 0 || denominator === BigInt(0)) return new Map();
  const parts = weights.map((item) => {
    const numerator = BigInt(total) * BigInt(item.weight);
    return {
      memberId: item.memberId,
      amount: Number(numerator / denominator),
      remainder: numerator % denominator,
    };
  });
  let remaining = total - sumMinor(parts.map((item) => item.amount));
  parts.sort((a, b) =>
    a.remainder === b.remainder
      ? a.memberId.localeCompare(b.memberId)
      : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of parts) {
    if (remaining === 0) break;
    part.amount += 1;
    remaining -= 1;
  }
  return new Map(parts.map((item) => [item.memberId, item.amount]));
}

/** All requests use the caller's transaction, including the payout transaction. */
async function readContext(
  tx: IDBTransaction,
  workspaceId: string,
  fiscalYearId: string,
): Promise<DistributionContext> {
  const [group, year, members, contributions, loans, repayments, distributions] = await Promise.all([
    read<WorkspaceRecord | undefined>(tx.objectStore("workspaces").get(workspaceId)),
    read<FiscalYearRecord | undefined>(tx.objectStore("fiscalYears").get(fiscalYearId)),
    read<MemberRecord[]>(tx.objectStore("members").index("by-workspace").getAll(workspaceId)),
    read<ContributionRecord[]>(tx.objectStore("contributions").index("by-workspace").getAll(workspaceId)),
    read<LoanRecord[]>(tx.objectStore("loans").index("by-workspace").getAll(workspaceId)),
    read<LoanRepaymentRecord[]>(tx.objectStore("loanRepayments").index("by-workspace").getAll(workspaceId)),
    read<SinkingFundDistributionRecord[]>(tx.objectStore("distributions").index("by-workspace").getAll(workspaceId)),
  ]);
  if (!group || group.isArchived) throw new Error("The selected Sinking Fund Group was not found.");
  if (!year || year.workspaceId !== workspaceId) throw new Error("The selected fiscal year was not found in this group.");
  const filter = <T extends { workspaceId: string; fiscalYearId: string }>(items: T[]) =>
    items.filter((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId);
  return {
    group, year, members: members.filter((item) => item.workspaceId === workspaceId),
    contributions: filter(contributions), loans: filter(loans),
    repayments: filter(repayments), distributions: filter(distributions),
  };
}

/** Pure preview shared by live data, sample verification, and backup integrity checks. */
export function calculateSinkingFundDistribution(context: DistributionContext): DistributionPreview {
  const totals = new Map<string, number>();
  for (const item of context.contributions) {
    totals.set(item.memberId, sumMinor([totals.get(item.memberId) ?? 0, item.amountMinor]));
  }
  const totalContributionsMinor = sumMinor([...totals.values()]);
  let realizedLoanInterestMinor = 0;
  let outstandingLoans = 0;
  for (const loan of context.loans) {
    if (["rejected", "cancelled"].includes(loan.status)) continue;
    const repaid = sumMinor(context.repayments.filter((item) => item.loanId === loan.id).map((item) => item.amountMinor));
    if (loan.status !== "paid" || repaid < loan.totalDueMinor) outstandingLoans += 1;
    minor(loan.totalDueMinor);
    minor(loan.interestMinor);
    if (loan.totalDueMinor > 0 && loan.interestMinor > 0) {
      const numerator = BigInt(Math.min(repaid, loan.totalDueMinor)) * BigInt(loan.interestMinor);
      const denominator = BigInt(loan.totalDueMinor);
      const rounded = Number((numerator * BigInt(2) + denominator) / (denominator * BigInt(2)));
      realizedLoanInterestMinor = sumMinor([realizedLoanInterestMinor, Math.min(loan.interestMinor, rounded)]);
    }
  }
  const weights = [...totals.entries()].map(([memberId, weight]) => ({ memberId, weight }));
  const earnings = allocateContributionWeightedInterest(realizedLoanInterestMinor, weights);
  const names = new Map(context.members.map((member) => [member.id, member.name]));
  const paidByMember = new Map(context.distributions.map((item) => [item.memberId, item.paidAt]));
  const lines = weights.map(({ memberId, weight }) => {
    const earningsShareMinor = earnings.get(memberId) ?? 0;
    const paidAt = paidByMember.get(memberId);
    return {
      memberId, memberName: names.get(memberId) ?? "Former member",
      contributionMinor: weight, earningsShareMinor,
      totalMinor: sumMinor([weight, earningsShareMinor]),
      ...(paidAt ? { paidAt } : {}),
    };
  }).sort((a, b) => a.memberName.localeCompare(b.memberName));
  const alreadyDistributed = lines.length > 0 && lines.every((item) => Boolean(item.paidAt));
  const distributionOn = context.year.distributionOn ?? null;
  const currentDate = today();
  let unavailableReason: string | undefined;
  if (context.year.status !== "closed") unavailableReason = "Close this fiscal year before recording its distribution.";
  else if (context.year.endsOn > currentDate) unavailableReason = "The fiscal year end date has not arrived yet.";
  else if (!distributionOn) unavailableReason = "Set a Sinking Fund Distribution Date for this fiscal year first.";
  else if (distributionOn < context.year.endsOn) unavailableReason = "The distribution date cannot be before the fiscal year end date.";
  else if (distributionOn > currentDate) unavailableReason = "The scheduled distribution date has not arrived yet.";
  else if (outstandingLoans > 0) unavailableReason = "Settle all loans in this fiscal year before distributing the fund.";
  else if (alreadyDistributed) unavailableReason = "All member payouts have already been recorded for this fiscal year.";
  else if (!lines.length) unavailableReason = "There are no recorded contributions to distribute.";
  return {
    fiscalYear: context.year, distributionOn, totalContributionsMinor,
    realizedLoanInterestMinor, totalDistributionMinor: sumMinor(lines.map((item) => item.totalMinor)),
    lines, alreadyDistributed, outstandingLoans, eligibleToDistribute: !unavailableReason,
    ...(unavailableReason ? { unavailableReason } : {}),
  };
}

export async function getSinkingFundDistributionPreview(workspaceId: string, fiscalYearId: string): Promise<DistributionPreview> {
  if (!workspaceId.trim() || !fiscalYearId.trim()) throw new Error("Select a group and fiscal year first.");
  const database = await openDatabase();
  const tx = database.transaction([...DATA_STORES], "readonly");
  return calculateSinkingFundDistribution(await readContext(tx, workspaceId, fiscalYearId));
}

/** Reads eligibility, calculates the amount, and writes the payout and audit atomically. */
export async function recordMemberSinkingFundDistribution(workspaceId: string, fiscalYearId: string, memberId: string): Promise<DistributionPreview> {
  if (!workspaceId.trim() || !fiscalYearId.trim()) throw new Error("Select a group and fiscal year first.");
  const database = await openDatabase();
  const tx = database.transaction([...DATA_STORES, "auditLogs"], "readwrite");
  let failure: Error | undefined;
  const completion = done(tx, () => failure);
  let result: DistributionPreview | undefined;
  try {
    const context = await readContext(tx, workspaceId, fiscalYearId);
    const preview = calculateSinkingFundDistribution(context);
    if (context.distributions.some((item) => item.memberId === memberId)) {
      throw new Error("This member's distribution has already been recorded. Refresh to view it.");
    }
    if (!preview.eligibleToDistribute) throw new Error(preview.unavailableReason ?? "This fiscal year is not ready for distribution.");
    const line = preview.lines.find((item) => item.memberId === memberId);
    if (!line) throw new Error("This member has no contribution balance to distribute.");
    const timestamp = new Date().toISOString();
    const paidAt = today();
    const record: SinkingFundDistributionRecord = {
      id: crypto.randomUUID(), workspaceId, fiscalYearId, memberId,
      memberName: line.memberName, distributionOn: preview.distributionOn!,
      contributionMinor: line.contributionMinor, earningsShareMinor: line.earningsShareMinor,
      totalMinor: line.totalMinor, currency: context.group.currency, paidAt,
      allocationMethod: "contribution_weighted", createdAt: timestamp, updatedAt: timestamp,
    };
    const audit: AuditLogRecord = {
      id: crypto.randomUUID(), workspaceId, fiscalYearId, action: "sinking_fund.member_distributed",
      entityType: "member_distribution", entityId: record.id,
      details: {
        memberId, memberName: line.memberName, contributionMinor: line.contributionMinor,
        earningsShareMinor: line.earningsShareMinor, totalMinor: line.totalMinor,
        currency: context.group.currency, distributionOn: preview.distributionOn,
        paidAt, allocationMethod: "contribution_weighted",
      },
      occurredAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
    };
    tx.objectStore("distributions").add(record);
    tx.objectStore("auditLogs").add(audit);
    result = calculateSinkingFundDistribution({ ...context, distributions: [...context.distributions, record] });
  } catch (cause) {
    failure = cause instanceof Error ? cause : new Error("Unable to record this distribution.");
    try { tx.abort(); } catch { /* A failed IndexedDB request may already have aborted it. */ }
  }
  await completion;
  if (!result) throw failure ?? new Error("The distribution was not recorded.");
  return result;
}
