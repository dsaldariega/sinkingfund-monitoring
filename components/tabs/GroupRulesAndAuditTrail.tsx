"use client";
import BusyLabel from "@/components/ui/BusyLabel";

import { useMemo } from "react";
import {
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  ShieldCheck,
} from "lucide-react";
import DataTable from "@/components/ui/DataTable";
import { collectionScheduleLabel, resolveCollectionSchedule } from "@/lib/db/collection-schedule";
import type {
  AuditLogRecord,
  FiscalYearRecord,
  WorkspaceRecord,
} from "@/lib/db/indexed-db";

type TierOverviewItem = {
  tier: string;
  displayName: string;
  enabled: boolean;
  loanEligible: boolean;
  maxHeadsPerMember: number | null;
  memberCount: number;
};

type Props = {
  workspace: WorkspaceRecord;
  audit: AuditLogRecord[];
  reportScope: string;
  fiscalYears: FiscalYearRecord[];
  fiscalYear: FiscalYearRecord | undefined;
  weeklyContributionPerHeadMinor: number;
  monthlyLoanInterestRatePercent: number;
  allowPartialPayments: boolean;
  allowHeadChangesDuringActiveFiscalYear: boolean;
  headPool: {
    allocated: number;
    current: number;
    reserved: number;
    totalAvailable: number | null;
    memberCapacity: number | null;
  };
  tiers: TierOverviewItem[];
  driveConnected: boolean;
  busy: boolean;
  backupExporting?: boolean;
  reportExporting?: boolean;
  driveConnecting?: boolean;
  onExportJSON: () => void;
  onExportCSV: () => void;
  onToggleDrive: () => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);

const actionLabel = (value: string) =>
  value
    .split(/[._]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const detailLabel = (value: string) =>
  value
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/^./, (character) => character.toUpperCase());

const detailValue = (key: string, value: unknown, currency: string): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "—";
    if (
      /amountMinor|principalMinor|interestMinor|totalDueMinor|payoutMinor|repaymentMinor|contributionMinor|totalMinor/i.test(
        key,
      )
    ) {
      return money(value, currency);
    }
    return new Intl.NumberFormat("en-PH").format(value);
  }
  if (typeof value === "string") {
    if (
      /^(weekStart|paidAt|startsOn|endsOn|distributionOn|effectiveFrom)$/i.test(key)
    ) {
      const date = new Date(value.length === 10 ? value + "T00:00:00" : value);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleDateString("en-PH", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
      }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(
        ([childKey, childValue]) =>
          detailLabel(childKey) + ": " + String(childValue),
      )
      .join(" · ");
  }
  return String(value);
};

const auditSummary = (
  log: AuditLogRecord,
  currency: string,
  fiscalYearName?: string,
): string => {
  const details = log.details ?? {};
  const action = log.action.toLowerCase();
  const parts: string[] = [];
  const member = details.memberName ?? details.borrowerName ?? details.name;
  if (typeof member === "string" && member) parts.push(member);

  const amount =
    details.amountMinor ??
    details.principalMinor ??
    details.payoutMinor ??
    details.repaymentMinor ??
    details.contributionMinor ??
    details.totalMinor;
  if (typeof amount === "number" && Number.isFinite(amount)) {
    const label = /repay/.test(action)
      ? "Repayment"
      : /contribut/.test(action)
        ? "Contribution"
        : /payout|distribut/.test(action)
          ? "Payout"
          : /loan/.test(action)
            ? "Loan principal"
            : "Amount";
    parts.push(label + ": " + money(amount, currency));
  }

  const previousShares =
    details.previousHeads ?? details.oldHeads ?? details.previousAllocatedHeads;
  const nextShares =
    details.allocatedHeads ?? details.newHeads ?? details.heads;
  if (typeof previousShares === "number" && typeof nextShares === "number") {
    parts.push("Shares: " + previousShares + " → " + nextShares);
  } else if (typeof nextShares === "number") {
    parts.push("Shares: " + nextShares);
  }

  const balance =
    details.balanceAfterMinor ?? details.remainingMinor ?? details.balanceMinor;
  if (typeof balance === "number" && Number.isFinite(balance)) {
    parts.push("Balance after: " + money(balance, currency));
  }
  const previousState = details.previousStatus ?? details.oldStatus;
  const state = details.newStatus ?? details.status ?? details.state;
  if (typeof previousState === "string" && typeof state === "string") {
    parts.push("Status: " + previousState + " → " + state);
  } else if (typeof state === "string") {
    parts.push("Status: " + state);
  }

  const dateValue =
    details.paidAt ??
    details.weekStart ??
    details.startsOn ??
    details.distributionOn;
  if (typeof dateValue === "string") {
    const date = new Date(
      dateValue.length === 10 ? dateValue + "T00:00:00" : dateValue,
    );
    if (!Number.isNaN(date.getTime())) {
      parts.push(
        "Date: " +
          date.toLocaleDateString("en-PH", {
            year: "numeric",
            month: "short",
            day: "numeric",
          }),
      );
    }
  }

  if (/fiscal.?year/.test(action) || /fiscal.?year/i.test(log.entityType)) {
    const year = fiscalYearName ?? details.fiscalYearName ?? details.name;
    if (typeof year === "string" && year && !parts.includes(year))
      parts.push(year);
    if (
      typeof details.startsOn === "string" &&
      typeof details.endsOn === "string"
    ) {
      parts.push("Period: " + details.startsOn + " to " + details.endsOn);
    }
  }
  if (typeof details.referenceId === "string")
    parts.push("Ref. " + details.referenceId);
  const summarizedKeys =
    /^(memberId|loanId|contributionId|currency|memberName|borrowerName|name|fiscalYearName|amountMinor|principalMinor|payoutMinor|repaymentMinor|contributionMinor|totalMinor|previousHeads|oldHeads|previousAllocatedHeads|allocatedHeads|newHeads|heads|balanceAfterMinor|remainingMinor|balanceMinor|newStatus|status|state|paidAt|weekStart|startsOn|distributionOn|endsOn|referenceId)$/i;
  for (const [key, value] of Object.entries(details)) {
    if (summarizedKeys.test(key) || value === undefined || value === null)
      continue;
    parts.push(detailLabel(key) + ": " + detailValue(key, value, currency));
  }
  return parts.length ? parts.join(" · ") : "Group record updated";
};

const timestamp = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-PH", {
        dateStyle: "medium",
        timeStyle: "short",
      });
};

export default function GroupRulesAndAuditTrail({
  workspace,
  audit,
  reportScope,
  fiscalYears,
  fiscalYear,
  weeklyContributionPerHeadMinor,
  monthlyLoanInterestRatePercent,
  allowPartialPayments,
  allowHeadChangesDuringActiveFiscalYear,
  headPool,
  tiers,
  driveConnected,
  busy,
  backupExporting = false,
  reportExporting = false,
  driveConnecting = false,
  onExportJSON,
  onExportCSV,
  onToggleDrive,
}: Props) {
  const safeAudit = useMemo(() => (Array.isArray(audit) ? audit : []), [audit]);
  const fiscalYearNames = useMemo(
    () =>
      new Map(
        (Array.isArray(fiscalYears) ? fiscalYears : []).map((year) => [
          year.id,
          year.name,
        ]),
      ),
    [fiscalYears],
  );

  const yearLabel = (log: AuditLogRecord) =>
    log.fiscalYearId
      ? (fiscalYearNames.get(log.fiscalYearId) ??
        (typeof log.details?.name === "string"
          ? log.details.name
          : "Fiscal Year unavailable"))
      : "All Group Activities";
  const summaryLabel = (log: AuditLogRecord) =>
    auditSummary(
      log,
      workspace.currency,
      fiscalYearNames.get(log.fiscalYearId ?? ""),
    );

  const ruleCard =
    "flex h-full flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5";
  const rowClass = "flex items-baseline justify-between gap-3 text-sm";

  return (
    <div className="space-y-6 animate-content-enter">
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-3">
        <section className={ruleCard}>
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-text-primary">
              1. Group Size &amp; Currency
            </h3>
            <div className="space-y-2.5">
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">Currency</span>
                <span className="text-right font-bold text-primary">
                  Philippine Peso (₱ PHP)
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">Member capacity</span>
                <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                  {headPool.memberCapacity ?? "Not set"}
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">
                  Total Available Shares
                </span>
                <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                  {headPool.totalAvailable === null
                    ? "Not set"
                    : headPool.totalAvailable + " heads"}
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">Shares Assigned</span>
                <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                  {headPool.current}
                </span>
              </div>
              {headPool.reserved > 0 && (
                <div className={rowClass}>
                  <span className="text-text-muted">
                    Reserved for scheduled increases
                  </span>
                  <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                    {headPool.reserved}
                  </span>
                </div>
              )}
              <div className={rowClass}>
                <span className="text-text-muted">Active-year share changes</span>
                <span className="text-right font-semibold">
                  {!fiscalYear
                    ? "Available after fiscal-year setup"
                    : allowHeadChangesDuringActiveFiscalYear
                      ? "Allowed from the next scheduled collection date"
                      : "Locked"}
                </span>
              </div>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-2.5 text-xs leading-5 text-text-muted">
            {!fiscalYear
              ? "Start a fiscal year to apply and view the share-change policy chosen during group setup."
              : allowHeadChangesDuringActiveFiscalYear
                ? "Changes to existing shares begin on the next scheduled collection date; earlier dues stay unchanged. Increases reserve capacity, and decreases free capacity when they take effect."
                : "Existing shares cannot increase or decrease while a fiscal year is active."}{" "}
            Initial shares can still be assigned when registering a member.
            This rule is saved during group setup.
          </p>
        </section>

        <section className={ruleCard}>
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-text-primary">
              2. Contribution Policy
            </h3>
            <div className="space-y-2.5">
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">
                  Contribution per Share
                </span>
                <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                  {money(weeklyContributionPerHeadMinor, workspace.currency)}
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">Schedule</span>
                <span className="whitespace-nowrap text-right font-semibold">
                  {fiscalYear ? collectionScheduleLabel(resolveCollectionSchedule(fiscalYear)) : "Select a fiscal year"}
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">
                  Contribution Rules
                </span>
                <span className="whitespace-nowrap text-right font-semibold">
                  {allowPartialPayments ? "Partial payments allowed" : "Full remaining balance required"}
                </span>
              </div>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-2.5 text-xs leading-5 text-text-muted">
            The ledger uses the selected fiscal year&apos;s locked schedule. Scheduled collection dates and payment dates must fall within that fiscal year. Bulk generation records the remaining balances as paid.
          </p>
        </section>

        <section className={ruleCard}>
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-text-primary">3. Loan Rules</h3>
            <div className="space-y-2.5">
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">Interest rate</span>
                <span className="whitespace-nowrap text-right font-semibold tabular-nums">
                  {monthlyLoanInterestRatePercent}% monthly
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">Interest Method</span>
                <span className="whitespace-nowrap text-right font-semibold">
                  Flat / Simple
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">
                  Member Tier Rules
                </span>
                <span className="whitespace-nowrap text-right font-semibold">
                  {tiers.length} configured
                </span>
              </div>
              <div className={rowClass}>
                <span className="shrink-0 text-text-muted">
                  Who Can Apply for a Loan
                </span>
                <span className="whitespace-nowrap text-right font-semibold">
                  {tiers.filter((tier) => tier.loanEligible).length} eligible
                  tiers
                </span>
              </div>
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-2.5 text-xs leading-5 text-text-muted">
            Quotes use flat monthly interest on the original loan amount.
            One outstanding loan per member is enforced. Repayments must cover at least
            one monthly amount or the smaller final balance. Track installment dates and late charges manually.
          </p>
        </section>
      </div>

      <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <Database className="size-4 shrink-0 text-primary" />
            <h3 className="text-base font-bold text-text-primary">
              Group Records &amp; Backups
            </h3>
          </div>
          <p className="text-xs leading-5 text-text-muted">
            Records for <strong>{workspace.name}</strong> are saved in this
            browser. Download a backup copy or connect Google Drive to store a
            backup.
          </p>
          <p className="text-xs leading-5 text-text-muted">
            {reportScope}
          </p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3 xl:w-auto xl:shrink-0">
          <button
            type="button"
            onClick={onExportJSON}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BusyLabel busy={backupExporting} label="Preparing backup…"><Download className="size-3.5 shrink-0" /> Group Backup</BusyLabel>
          </button>
          <button
            type="button"
            onClick={onExportCSV}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:border-border hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BusyLabel busy={reportExporting} label="Generating CSV…"><FileSpreadsheet className="size-3.5 shrink-0" /> Contribution CSV</BusyLabel>
          </button>
          <button
            type="button"
            onClick={onToggleDrive}
            disabled={busy}
            className={
              "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 " +
              (driveConnected
                ? "border-primary/25 bg-primary-soft text-primary"
                : "border-border bg-surface text-text-primary hover:border-border hover:bg-background")
            }
          >
            <BusyLabel busy={driveConnecting} label="Connecting…"><Cloud className="size-3.5 shrink-0 text-primary" />{driveConnected ? "Drive Connected" : "Connect Drive"}</BusyLabel>
          </button>
        </div>
      </section>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="flex min-w-0 flex-col gap-1 border-b border-border p-4 sm:p-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <ShieldCheck className="size-4 text-primary" />
            <h3 className="min-w-0 wrap-break-word text-base font-bold text-text-primary">
              Recent Activity
            </h3>
          </div>
          <p className="text-xs text-text-muted">
            Up to 50 of the most recent activities for the selected fiscal year.
          </p>
        </div>
        <DataTable
          data={safeAudit}
          getSearchValues={(log) => [
            actionLabel(log.action),
            detailLabel(log.entityType),
            summaryLabel(log),
            yearLabel(log),
            timestamp(log.occurredAt),
          ]}
          getRowKey={(log) => log.id}
          emptyMessage="No activity to show for the selected fiscal year."
          tableClassName="w-full min-w-[820px] table-fixed border-collapse text-left"
          thClassName="border-b border-border bg-background px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-text-muted"
          tdClassName="border-b border-border px-4 py-3 text-xs"
          tbodyClassName="divide-y divide-border text-xs"
          mobileColumns={["activity", "type", "details", "year", "date"]}
          columns={[
            {
              key: "activity",
              header: "Activity",
              minWidth: 150,
              weight: 1.0,
              cellClassName:
                "break-words font-semibold text-text-primary [overflow-wrap:anywhere]",
              render: (log) => actionLabel(log.action),
            },
            {
              key: "type",
              header: "Record Type",
              minWidth: 130,
              weight: 0.8,
              headerClassName: "text-center",
              cellClassName: "text-center",
              render: (log) => (
                <span className="inline-flex whitespace-nowrap rounded-md border border-border bg-background px-2 py-1 font-bold text-text-primary">
                  {detailLabel(log.entityType)}
                </span>
              ),
            },
            {
              key: "details",
              header: "Transaction Details",
              minWidth: 260,
              weight: 2.3,
              cellClassName:
                "break-words text-text-primary [overflow-wrap:anywhere]",
              render: summaryLabel,
            },
            {
              key: "year",
              header: "Fiscal Year",
              minWidth: 140,
              weight: 0.95,
              cellClassName:
                "break-words text-text-muted [overflow-wrap:anywhere]",
              render: yearLabel,
            },
            {
              key: "date",
              header: "Date & Time",
              minWidth: 155,
              weight: 0.95,
              headerClassName: "text-right",
              cellClassName:
                "break-words text-right text-text-muted [overflow-wrap:anywhere] sm:whitespace-nowrap",
              render: (log) => timestamp(log.occurredAt),
            },
          ]}
        />
      </section>
    </div>
  );
}
