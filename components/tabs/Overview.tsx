"use client";
import BusyLabel from "@/components/ui/BusyLabel";

import type { ReactNode } from "react";
import DataTable, { type DataTableColumn } from "@/components/ui/DataTable";
import {
  ArrowUpRight,
  CheckCircle2,
  FileText,
  HandCoins,
  Landmark,
  RefreshCw,
  Users,
  Wallet,
} from "lucide-react";
import type {
  AuditLogRecord,
  FiscalYearRecord,
  WorkspaceRecord,
} from "@/lib/db/indexed-db";

type ContributionLine = {
  memberId: string;
  memberName: string;
  allocatedHeads: number;
  dueMinor: number;
  paidMinor: number;
  remainingMinor: number;
};

type ContributionSummary = {
  totalDueMinor: number;
  totalPaidMinor: number;
  totalRemainingMinor: number;
  members: ContributionLine[];
} | null;

type LoanSummary = {
  loan: { id: string; status: string };
  memberName: string;
  remainingMinor: number;
};

type Props = {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  fiscalYearLabel: string;
  currentWeekLabel: string;
  hasCollectionDate?: boolean;
  contributionPerHeadMinor: number;
  contributionFrequencyLabel: string;
  loanInterestRatePercent: number;
  loanCalculationLabel: string;
  summary: ContributionSummary;
  members: Array<{ id: string; name: string; status: "active" | "inactive" }>;
  loans: LoanSummary[];
  audit: AuditLogRecord[];
  availableFundsMinor: number | null;
  totalFiscalYearContributionsMinor: number | null;
  allocatedHeads: number;
  totalAvailableHeads: number | null;
  totalMemberCapacity: number | null;
  busy: boolean;
  onExportMonthlyReport: () => void;
  reportExporting?: boolean;
  onBulkGenerate: () => void;
  onRecordContribution: (memberId?: string) => void;
  onNewLoan: () => void;
  onNavigate: (section: "contributions" | "loans" | "audit") => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);

const dateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
};

const actionLabel = (action: string) =>
  action
    .split(/[._]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

function MetricCard({
  label,
  value,
  note,
  icon,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  icon: ReactNode;
  tone: "emerald" | "sky" | "amber" | "violet";
}) {
  const tones = {
    emerald: "bg-success-soft text-success-text",
    sky: "bg-primary-soft text-primary",
    amber: "bg-warning-soft text-warning-text",
    violet: "bg-primary-soft text-primary",
  };

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
          {label}
        </span>
        <span
          className={
            "flex size-8 shrink-0 items-center justify-center rounded-lg " +
            tones[tone]
          }
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 min-w-0 wrap-break-word text-xl font-bold tabular-nums text-text-primary sm:text-2xl">
        {value}
      </p>
      <p className="mt-1.5 text-xs leading-5 text-text-muted">{note}</p>
    </section>
  );
}

export default function OverviewAndTreasury({
  workspace,
  fiscalYear,
  fiscalYearLabel,
  currentWeekLabel,
  hasCollectionDate = true,
  contributionPerHeadMinor,
  contributionFrequencyLabel,
  loanInterestRatePercent,
  loanCalculationLabel,
  summary,
  members,
  loans,
  audit,
  availableFundsMinor,
  totalFiscalYearContributionsMinor,
  allocatedHeads,
  totalAvailableHeads,
  totalMemberCapacity,
  busy,
  onExportMonthlyReport,
  reportExporting = false,
  onBulkGenerate,
  onRecordContribution,
  onNewLoan,
  onNavigate,
}: Props) {
  const activeMembers = members.filter((member) => member.status === "active");
  const activeLoans = loans.filter((item) => item.loan.status === "active");
  const activeLoanBalance = activeLoans.reduce(
    (total, item) => total + item.remainingMinor,
    0,
  );
  const pendingMembers = (summary?.members ?? []).filter(
    (member) => member.remainingMinor > 0,
  );
  const headUtilizationPct =
    totalAvailableHeads && totalAvailableHeads > 0
      ? Math.min(100, Math.round((allocatedHeads / totalAvailableHeads) * 100))
      : 0;
  const canTransact = fiscalYear?.status === "active";
  const canCollect = canTransact && hasCollectionDate;
  const memberNames = new Map(
    members.map((member) => [member.id, member.name]),
  );
  const activityDetails = (log: AuditLogRecord) => {
    const details = log.details ?? {};
    const memberId =
      typeof details.memberId === "string" ? details.memberId : "";
    const memberName =
      (typeof details.memberName === "string" && details.memberName) ||
      (typeof details.borrowerName === "string" && details.borrowerName) ||
      (memberId ? memberNames.get(memberId) : undefined);
    const action = log.action.toLowerCase();
    const parts: string[] = [];
    if (memberName) parts.push(memberName);
    const amount =
      typeof details.amountMinor === "number" &&
      Number.isFinite(details.amountMinor)
        ? details.amountMinor
        : typeof details.principalMinor === "number" &&
            Number.isFinite(details.principalMinor)
          ? details.principalMinor
          : null;
    if (amount !== null) {
      const label = /repay|payment|contribut|payout|distribut/.test(action)
        ? "Amount"
        : "Principal";
      parts.push(label + ": " + money(amount, workspace.currency));
    }
    const before = details.previousHeads ?? details.oldHeads;
    const after = details.allocatedHeads ?? details.newHeads ?? details.heads;
    if (typeof before === "number" && typeof after === "number")
      parts.push("Shares: " + before + " → " + after);
    else if (typeof after === "number") parts.push("Shares: " + after);
    const balance =
      details.balanceAfterMinor ??
      details.remainingMinor ??
      details.balanceMinor;
    if (typeof balance === "number" && Number.isFinite(balance))
      parts.push("Balance after: " + money(balance, workspace.currency));
    const state = details.newStatus ?? details.status ?? details.state;
    if (typeof state === "string") parts.push("State: " + state);
    if (typeof details.weekStart === "string") {
      const date = new Date(details.weekStart + "T00:00:00");
      if (!Number.isNaN(date.getTime()))
        parts.push(
          "Collection date " +
            date.toLocaleDateString("en-PH", {
              month: "short",
              day: "numeric",
              year: "numeric",
            }),
        );
    }
    if (typeof details.reference === "string")
      parts.push("Ref. " + details.reference);
    if (!parts.length && /fiscal.?year/.test(action)) {
      parts.push(
        typeof details.fiscalYearName === "string"
          ? details.fiscalYearName
          : "Fiscal year settings updated",
      );
      if (
        typeof details.startsOn === "string" &&
        typeof details.endsOn === "string"
      )
        parts.push(details.startsOn + " to " + details.endsOn);
    }
    return parts.length ? parts.join(" · ") : "Group record updated";
  };

  return (
    <div className="space-y-6 animate-content-enter">
      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
            <span>Group Fund Overview</span>
            <span aria-hidden="true">•</span>
            <span>{currentWeekLabel}</span>
          </div>
          <h2 className="mt-1 min-w-0 wrap-break-word text-xl font-bold text-text-primary sm:text-2xl">
            {workspace.name}
          </h2>
          <p className="mt-1 text-sm text-text-muted">
            {money(contributionPerHeadMinor, workspace.currency)} / head
            <span className="mx-2 text-border">•</span>
            {contributionFrequencyLabel}
            <span className="mx-2 text-border">•</span>
            {loanInterestRatePercent}% Monthly {loanCalculationLabel}
            {fiscalYearLabel ? (
              <>
                <span className="mx-2 text-border">•</span>
                {fiscalYearLabel} · {fiscalYear?.status ?? "unknown"}
              </>
            ) : null}
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2.5 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={onBulkGenerate}
            disabled={busy || !canCollect}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={16} className="shrink-0" />
            <span>Bulk Generate Dues</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("contributions")}
            disabled={busy || !canCollect}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Wallet size={16} className="shrink-0 text-primary" />
            <span>Record Contribution</span>
          </button>
          <button
            type="button"
            onClick={onExportMonthlyReport}
            disabled={busy || !fiscalYear || !hasCollectionDate}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BusyLabel busy={reportExporting} label="Generating CSV…"><FileText size={16} className="shrink-0 text-primary" /><span>Contribution CSV</span></BusyLabel>
          </button>
          <button
            type="button"
            onClick={onNewLoan}
            disabled={busy || !canTransact || activeMembers.length === 0}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <HandCoins size={16} className="shrink-0 text-warning-text" />
            <span>New Loan Application</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Available Group Funds"
          value={
            availableFundsMinor === null
              ? "—"
              : money(availableFundsMinor, workspace.currency)
          }
          note="Contributions + repayments − principal released − payouts"
          icon={<Landmark size={16} />}
          tone="emerald"
        />
        <MetricCard
          label={
            fiscalYearLabel
              ? fiscalYearLabel + " Contributions"
              : "Fiscal Year Contributions"
          }
          value={
            totalFiscalYearContributionsMinor === null
              ? "—"
              : money(totalFiscalYearContributionsMinor, workspace.currency)
          }
          note="Used to calculate Gold-tier loan limits"
          icon={<ArrowUpRight size={16} />}
          tone="emerald"
        />
        <MetricCard
          label="Outstanding Loans"
          value={money(activeLoanBalance, workspace.currency)}
          note={"Across " + activeLoans.length + " active loan(s)"}
          icon={<HandCoins size={16} />}
          tone="amber"
        />
        <MetricCard
          label="Group Shares Used"
          value={
            totalAvailableHeads === null
              ? allocatedHeads + " allocated"
              : allocatedHeads + " / " + totalAvailableHeads + " Heads"
          }
          note={
            totalMemberCapacity === null
              ? activeMembers.length + " active members"
              : activeMembers.length +
                " / " +
                totalMemberCapacity +
                " Members registered"
          }
          icon={<Users size={16} />}
          tone="violet"
        />
      </div>

      {totalAvailableHeads !== null && (
        <div className="-mt-3 rounded-full bg-background">
          <div
            className="h-1.5 rounded-full bg-primary transition-[width] duration-500"
            style={{ width: headUtilizationPct + "%" }}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex h-auto min-h-0 flex-col rounded-2xl border border-border bg-surface px-5 pt-5 pb-0 shadow-sm lg:h-155 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-text-primary">
                Current Period Balances
              </h3>
              <p className="mt-0.5 text-xs leading-5 text-text-muted">
                {currentWeekLabel}
              </p>
            </div>
            <span className="rounded-full border border-warning/30 bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text">
              {pendingMembers.length} Pending
            </span>
          </div>

          <DataTable
            data={summary ? pendingMembers : []}
            getSearchValues={(member) => [
              member.memberName,
              member.allocatedHeads + " head(s)",
              money(member.remainingMinor, workspace.currency),
            ]}
            columns={
              [
                {
                  key: "member",
                  header: "Member",
                  minWidth: 150,
                  weight: 1.5,
                  render: (member) => (
                    <div className="min-w-0">
                      <p className="min-w-0 wrap-break-word font-semibold text-text-primary">
                        {member.memberName}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-text-muted">
                        {member.allocatedHeads} head(s)
                      </p>
                    </div>
                  ),
                },
                {
                  key: "remaining",
                  header: "Remaining",
                  minWidth: 115,
                  weight: 0.9,
                  headerClassName: "text-right",
                  cellClassName: "text-right",
                  render: (member) => (
                    <span className="font-semibold tabular-nums text-danger-text">
                      {money(member.remainingMinor, workspace.currency)}
                    </span>
                  ),
                },
                {
                  key: "action",
                  header: "Action",
                  minWidth: 100,
                  weight: 0.7,
                  headerClassName: "text-right",
                  cellClassName: "text-right",
                  render: (member) => (
                    <button
                      type="button"
                      onClick={() => onRecordContribution(member.memberId)}
                      disabled={busy || !canTransact}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Collect
                    </button>
                  ),
                },
              ] satisfies DataTableColumn<ContributionLine>[]
            }
            getRowKey={(member) => member.memberId}
            emptyContent={
              !summary ? (
                <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                  <p className="text-sm font-semibold text-text-primary">
                    Collection summary unavailable
                  </p>
                  <p className="max-w-xs text-xs text-text-muted">
                    Select a fiscal year in Settings to review this
                    period&apos;s balances.
                  </p>
                </div>
              ) : members.length === 0 || activeMembers.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                  <Users size={30} className="mb-1 text-text-muted" />
                  <p className="text-sm font-semibold text-text-primary">
                    No active members to collect from
                  </p>
                  <p className="max-w-xs text-xs leading-5 text-text-muted">
                    Add a member or reactivate an existing member, then assign
                    their shares in Members to start collections.
                  </p>
                </div>
              ) : summary.members.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                  <Wallet size={30} className="mb-1 text-text-muted" />
                  <p className="text-sm font-semibold text-text-primary">
                    No collection records for this fiscal year yet
                  </p>
                  <p className="max-w-xs text-xs leading-5 text-text-muted">
                    Assign active members to this fiscal year, then generate
                    collection dues or record the first contribution. Their balances
                    will appear here.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                  <CheckCircle2 size={30} className="mb-1 text-primary" />
                  <p className="text-sm font-semibold text-primary">
                    All Members Settled for This Period!
                  </p>
                  <p className="text-xs text-primary">
                    Every active head has been paid in full. New collection
                    entries will appear here.
                  </p>
                </div>
              )
            }
            emptyMessage="No pending balances."
            tableClassName="w-full min-w-[420px] table-fixed text-left text-sm"
            thClassName="border-b border-border px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            tdClassName="border-b border-border px-3 py-3 align-middle text-sm text-text-primary"
            fillHeight
          />
        </section>

        <section className="flex h-auto min-h-0 flex-col rounded-2xl border border-border bg-surface px-5 pt-5 pb-0 shadow-sm lg:h-155 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-text-primary">
                Recent Group Activity
              </h3>
              <p className="mt-0.5 text-xs text-text-muted">
                Latest contributions, loan payments, payouts, and changes to
                group records.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("audit")}
              className="shrink-0 text-xs font-semibold text-primary transition hover:text-primary-hover"
            >
              View Full History <ArrowUpRight size={13} className="inline" />
            </button>
          </div>

          <DataTable
            data={audit}
            getSearchValues={(log) => [
              actionLabel(log.action),
              log.entityType,
              activityDetails(log),
              dateTime(log.occurredAt),
            ]}
            pageSize={10}
            columns={
              [
                {
                  key: "activity",
                  header: "Activity",
                  minWidth: 150,
                  weight: 1.0,
                  render: (log) => (
                    <div className="min-w-0">
                      <p className="font-semibold text-text-primary">
                        {actionLabel(log.action)}
                      </p>
                      <span className="mt-1 inline-flex rounded-md bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                        {log.entityType}
                      </span>
                    </div>
                  ),
                },
                {
                  key: "details",
                  header: "Transaction Details",
                  minWidth: 240,
                  weight: 2.2,
                  render: (log) => (
                    <p className="min-w-0 wrap-break-word whitespace-normal text-xs leading-5 text-text-muted">
                      {activityDetails(log)}
                    </p>
                  ),
                },
                {
                  key: "date",
                  header: "Date & Time",
                  minWidth: 150,
                  weight: 0.9,
                  headerClassName: "text-right",
                  cellClassName:
                    "break-words text-right text-xs text-text-muted [overflow-wrap:anywhere] sm:whitespace-nowrap",
                  render: (log) => dateTime(log.occurredAt),
                },
              ] satisfies DataTableColumn<AuditLogRecord>[]
            }
            getRowKey={(log) => log.id}
            emptyMessage="No activities recorded yet."
            emptyContent={
              <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                <p className="text-sm font-semibold text-text-primary">
                  No activities recorded yet
                </p>
                <p className="text-xs text-text-muted">
                  Recorded group actions will appear here.
                </p>
              </div>
            }
            tableClassName="w-full min-w-[620px] table-fixed text-left text-sm"
            thClassName="border-b border-border/80 bg-background/90 px-3 py-3 text-[10px] font-semibold uppercase tracking-wider text-text-muted"
            tdClassName="border-b border-border px-3 py-3 align-top text-sm text-text-primary"
            fillHeight
          />
        </section>
      </div>
    </div>
  );
}
