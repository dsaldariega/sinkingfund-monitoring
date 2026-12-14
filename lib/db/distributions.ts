import { openDatabase, type AuditLogRecord, type ContributionRecord, type FiscalYearRecord, type LoanRecord, type LoanRepaymentRecord, type MemberRecord, type SinkingFundDistributionRecord, type WorkspaceRecord } from "@/lib/db/indexed-db";

export interface DistributionLine { memberId: string; memberName: string; contributionMinor: number; earningsShareMinor: number; totalMinor: number; paidAt?: string; }
export interface DistributionPreview {
  fiscalYear: FiscalYearRecord; distributionOn: string | null; totalContributionsMinor: number;
  realizedLoanInterestMinor: number; totalDistributionMinor: number; lines: DistributionLine[];
  alreadyDistributed: boolean; outstandingLoans: number; eligibleToDistribute: boolean; unavailableReason?: string;
}
function read<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to read distribution records."));
  });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("The distribution transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("The distribution transaction was cancelled."));
  });
}
const today = () => new Date().toISOString().slice(0, 10);
function allocate(total: number, weights: Array<{ memberId: string; weight: number }>) {
  const denominator = weights.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0 || denominator <= 0) return new Map<string, number>();
  const parts = weights.map((item) => {
    const exact = total * item.weight / denominator;
    return { memberId: item.memberId, amount: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let remaining = total - parts.reduce((sum, item) => sum + item.amount, 0);
  parts.sort((a, b) => b.remainder - a.remainder || a.memberId.localeCompare(b.memberId));
  for (let i = 0; i < parts.length && remaining > 0; i += 1, remaining -= 1) parts[i].amount += 1;
  return new Map(parts.map((item) => [item.memberId, item.amount]));
}
async function loadData(workspaceId: string, fiscalYearId: string) {
  if (!workspaceId.trim() || !fiscalYearId.trim()) throw new Error("Select a group and fiscal year first.");
  const database = await openDatabase();
  const tx = database.transaction(["workspaces", "fiscalYears", "members", "contributions", "loans", "loanRepayments", "distributions"], "readonly");
  const [workspace, fiscalYear, members, contributions, loans, repayments, distributions] = await Promise.all([
    read(tx.objectStore("workspaces").get(workspaceId)),
    read(tx.objectStore("fiscalYears").get(fiscalYearId)),
    read(tx.objectStore("members").index("by-workspace").getAll(workspaceId)),
    read(tx.objectStore("contributions").index("by-workspace").getAll(workspaceId)),
    read(tx.objectStore("loans").index("by-workspace").getAll(workspaceId)),
    read(tx.objectStore("loanRepayments").index("by-workspace").getAll(workspaceId)),
    read(tx.objectStore("distributions").index("by-workspace").getAll(workspaceId)),
  ]);
  const group = workspace as WorkspaceRecord | undefined;
  const year = fiscalYear as FiscalYearRecord | undefined;
  if (!group || group.isArchived) throw new Error("The selected Sinking Fund Group was not found.");
  if (!year || year.workspaceId !== workspaceId) throw new Error("The selected fiscal year was not found in this group.");
  const filter = <T extends { workspaceId: string; fiscalYearId: string }>(items: T[]) => items.filter((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId);
  return { database, group, year, members: members as MemberRecord[], contributions: filter(contributions as ContributionRecord[]), loans: filter(loans as LoanRecord[]), repayments: filter(repayments as LoanRepaymentRecord[]), distributions: filter(distributions as SinkingFundDistributionRecord[]) };
}
function calculate(context: Awaited<ReturnType<typeof loadData>>): DistributionPreview {
  const totals = new Map<string, number>();
  for (const item of context.contributions) totals.set(item.memberId, (totals.get(item.memberId) ?? 0) + item.amountMinor);
  const totalContributionsMinor = context.contributions.reduce((sum, item) => sum + item.amountMinor, 0);
  let realizedLoanInterestMinor = 0;
  let outstandingLoans = 0;
  for (const loan of context.loans) {
    if (["rejected", "cancelled"].includes(loan.status)) continue;
    const repaid = context.repayments.filter((item) => item.loanId === loan.id).reduce((sum, item) => sum + item.amountMinor, 0);
    if (loan.status !== "paid" || repaid < loan.totalDueMinor) outstandingLoans += 1;
    if (loan.totalDueMinor > 0 && loan.interestMinor > 0) realizedLoanInterestMinor += Math.min(loan.interestMinor, Math.round(Math.min(repaid, loan.totalDueMinor) * loan.interestMinor / loan.totalDueMinor));
  }
  const weights = [...totals.entries()].map(([memberId, weight]) => ({ memberId, weight }));
  const earnings = allocate(realizedLoanInterestMinor, weights);
  const names = new Map(context.members.map((member) => [member.id, member.name]));
  const paidByMember = new Map(context.distributions.map((item) => [item.memberId, item.paidAt]));
  const lines = weights.map(({ memberId, weight }) => {
    const earningsShareMinor = earnings.get(memberId) ?? 0;
    const paidAt = paidByMember.get(memberId);
    return { memberId, memberName: names.get(memberId) ?? "Former member", contributionMinor: weight, earningsShareMinor, totalMinor: weight + earningsShareMinor, ...(paidAt ? { paidAt } : {}) };
  }).sort((a, b) => a.memberName.localeCompare(b.memberName));
  const alreadyDistributed = lines.length > 0 && lines.every((item) => Boolean(item.paidAt));
  const distributionOn = context.year.distributionOn ?? null;
  let unavailableReason: string | undefined;
  if (context.year.status !== "closed") unavailableReason = "Close this fiscal year before recording its distribution.";
  else if (context.year.endsOn > today()) unavailableReason = "The fiscal year end date has not arrived yet.";
  else if (!distributionOn) unavailableReason = "Set a Sinking Fund Distribution Date for this fiscal year first.";
  else if (distributionOn > today()) unavailableReason = "The scheduled distribution date has not arrived yet.";
  else if (outstandingLoans > 0) unavailableReason = "Settle all loans in this fiscal year before distributing the fund.";
  else if (alreadyDistributed) unavailableReason = "All member payouts have already been recorded for this fiscal year.";
  else if (!lines.length) unavailableReason = "There are no recorded contributions to distribute.";
  return { fiscalYear: context.year, distributionOn, totalContributionsMinor, realizedLoanInterestMinor, totalDistributionMinor: lines.reduce((sum, item) => sum + item.totalMinor, 0), lines, alreadyDistributed, outstandingLoans, eligibleToDistribute: !unavailableReason, ...(unavailableReason ? { unavailableReason } : {}) };
}
export async function getSinkingFundDistributionPreview(workspaceId: string, fiscalYearId: string): Promise<DistributionPreview> {
  return calculate(await loadData(workspaceId, fiscalYearId));
}
/** Records one member's payout atomically and appends its audit event. */
export async function recordMemberSinkingFundDistribution(workspaceId: string, fiscalYearId: string, memberId: string): Promise<DistributionPreview> {
  const context = await loadData(workspaceId, fiscalYearId);
  const preview = calculate(context);
  if (!preview.eligibleToDistribute) throw new Error(preview.unavailableReason ?? "This fiscal year is not ready for distribution.");
  const line = preview.lines.find((item) => item.memberId === memberId);
  if (!line) throw new Error("This member has no contribution balance to distribute.");
  if (line.paidAt) throw new Error("This member's distribution has already been recorded.");
  const paidAt = today();
  const tx = context.database.transaction(["distributions", "auditLogs"], "readwrite");
  const completion = done(tx);
  const store = tx.objectStore("distributions");
  const auditStore = tx.objectStore("auditLogs");
  const existing = store.index("by-workspace").getAll(workspaceId);
  existing.onsuccess = () => {
    if ((existing.result as SinkingFundDistributionRecord[]).some((item) => item.fiscalYearId === fiscalYearId && item.memberId === memberId)) { tx.abort(); return; }
    const timestamp = new Date().toISOString();
    const record: SinkingFundDistributionRecord = {
      id: crypto.randomUUID(), workspaceId, fiscalYearId, memberId, memberName: line.memberName,
      distributionOn: preview.distributionOn!, contributionMinor: line.contributionMinor,
      earningsShareMinor: line.earningsShareMinor, totalMinor: line.totalMinor,
      currency: context.group.currency, paidAt, allocationMethod: "contribution_weighted",
      createdAt: timestamp, updatedAt: timestamp,
    };
    const audit: AuditLogRecord = {
      id: crypto.randomUUID(), workspaceId, fiscalYearId, action: "sinking_fund.member_distributed",
      entityType: "member_distribution", entityId: record.id,
      details: { memberId, memberName: line.memberName, contributionMinor: line.contributionMinor, earningsShareMinor: line.earningsShareMinor, totalMinor: line.totalMinor, currency: context.group.currency, distributionOn: preview.distributionOn, paidAt, allocationMethod: "contribution_weighted" },
      occurredAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
    };
    store.add(record); auditStore.add(audit);
  };
  existing.onerror = () => tx.abort();
  try { await completion; }
  catch (cause) {
    if (tx.error?.name === "AbortError") throw new Error("This member's distribution has already been recorded. Refresh to view it.");
    throw cause;
  }
  return calculate(await loadData(workspaceId, fiscalYearId));
}
