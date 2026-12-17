"use client";

import { useMemo, useState } from "react";
import {
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  Search,
  ShieldCheck,
} from "lucide-react";
import DataTable from "@/components/ui/DataTable";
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
  fiscalYears: FiscalYearRecord[];
  weeklyContributionPerHeadMinor: number;
  monthlyLoanInterestRatePercent: number;
  headPool: {
    allocated: number;
    totalAvailable: number | null;
    memberCapacity: number | null;
  };
  tiers: TierOverviewItem[];
  driveConnected: boolean;
  busy: boolean;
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
    if (/^(weekStart|paidAt|startsOn|endsOn|distributionOn)$/i.test(key)) {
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
  fiscalYears,
  weeklyContributionPerHeadMinor,
  monthlyLoanInterestRatePercent,
  headPool,
  tiers,
  driveConnected,
  busy,
  onExportJSON,
  onExportCSV,
  onToggleDrive,
}: Props) {
  const [auditSearch, setAuditSearch] = useState("");
  const fiscalYearNames = useMemo(
    () => new Map(fiscalYears.map((year) => [year.id, year.name])),
    [fiscalYears],
  );
  const filteredLogs = useMemo(() => {
    const query = auditSearch.trim().toLowerCase();
    if (!query) return audit;
    return audit.filter((log) =>
      [
        log.action,
        log.entityType,
        log.entityId ?? "",
        log.fiscalYearId ?? "",
        fiscalYearNames.get(log.fiscalYearId ?? "") ?? "",
        JSON.stringify(log.details ?? {}),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [audit, auditSearch, fiscalYearNames]);

  const ruleCard =
    "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
  const rowClass = "flex items-start justify-between gap-3 text-sm";

  return (
    <div className="space-y-6 animate-content-enter">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <section className={ruleCard + " space-y-3"}>
          <h3 className="text-sm font-bold text-slate-900">
            1. Group Size & Currency
          </h3>
          <div className="space-y-2.5">
            <div className={rowClass}>
              <span className="text-slate-500">Currency</span>
              <span className="font-bold text-emerald-700">
                Philippine Peso (₱ PHP)
              </span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Member capacity</span>
              <span className="font-semibold tabular-nums">
                {headPool.memberCapacity ?? "Not set"}
              </span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Total Available Shares</span>
              <span className="font-semibold tabular-nums">
                {headPool.totalAvailable === null
                  ? "Not set"
                  : headPool.totalAvailable + " heads"}
              </span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Shares Assigned</span>
              <span className="font-semibold tabular-nums">
                {headPool.allocated}
              </span>
            </div>
          </div>
        </section>

        <section className={ruleCard + " space-y-3"}>
          <h3 className="text-sm font-bold text-slate-900">
            2. Contribution policy
          </h3>
          <div className="space-y-2.5">
            <div className={rowClass}>
              <span className="text-slate-500">Contribution per Share</span>
              <span className="font-semibold">
                {money(weeklyContributionPerHeadMinor, workspace.currency)}
              </span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Schedule</span>
              <span className="font-semibold">Weekly</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Contribution Rules</span>
              <span className="font-semibold">Group Settings</span>
            </div>
            <p className="border-t border-slate-100 pt-2 text-xs leading-5 text-slate-500">
              The current application records weekly contributions. Historical
              transactions retain their recorded amounts.
            </p>
          </div>
        </section>

        <section className={ruleCard + " space-y-3"}>
          <h3 className="text-sm font-bold text-slate-900">3. Loan Rules</h3>
          <div className="space-y-2.5">
            <div className={rowClass}>
              <span className="text-slate-500">Interest rate</span>
              <span className="font-semibold">
                {monthlyLoanInterestRatePercent}% monthly
              </span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Interest Method</span>
              <span className="font-semibold">Flat / Simple</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Member Tier Rules</span>
              <span className="font-semibold">{tiers.length} configured</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Who Can Apply for a Loan</span>
              <span className="font-semibold">
                {tiers.filter((tier) => tier.loanEligible).length} eligible
                tiers
              </span>
            </div>
          </div>
        </section>
      </div>

      <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <Database className="size-4 shrink-0 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">
              Group Records &amp; Backups
            </h3>
          </div>
          <p className="text-xs leading-5 text-slate-500">
            Records for <strong>{workspace.name}</strong> are saved in this
            browser. Download a backup copy or connect Google Drive to store a
            backup.
          </p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-3 xl:w-auto xl:shrink-0">
          <button
            type="button"
            onClick={onExportJSON}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="size-3.5 shrink-0" /> Group Backup
          </button>
          <button
            type="button"
            onClick={onExportCSV}
            disabled={busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileSpreadsheet className="size-3.5 shrink-0" /> Monthly Report
          </button>
          <button
            type="button"
            onClick={onToggleDrive}
            disabled={busy}
            className={
              "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 " +
              (driveConnected
                ? "border-sky-300 bg-sky-50 text-sky-800"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50")
            }
          >
            <Cloud className="size-3.5 shrink-0 text-sky-600" />
            {driveConnected ? "Drive Connected" : "Connect Drive"}
          </button>
        </div>
      </section>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex min-w-0 flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-600" />
              <h3 className="min-w-0 wrap-break-word text-base font-bold text-slate-900">
                Recent Activity & Transaction History
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              A history of group changes, payments, loans, and other financial
              activities.
            </p>
          </div>
          <div className="relative w-full min-w-0 sm:w-72">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={auditSearch}
              onChange={(event) => setAuditSearch(event.target.value)}
              placeholder="Search activities and transactions..."
              className="min-h-11 w-full min-w-0 rounded-xl sm:min-h-0 border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        </div>
        <DataTable
          data={filteredLogs}
          getRowKey={(log) => log.id}
          emptyMessage={
            audit.length
              ? "No activities match your search."
              : "No activity has been recorded yet."
          }
          tableClassName="w-full min-w-[760px] text-left"
          thClassName="border-b border-slate-200 bg-slate-50 px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500"
          tdClassName="border-b border-slate-100 px-4 py-3 text-xs"
          tbodyClassName="divide-y divide-slate-100 text-xs"
          mobileColumns={["activity", "type", "details", "year", "date"]}
          columns={[
            {
              key: "activity",
              header: "Activity",
              cellClassName:
                "break-words font-semibold text-slate-800 [overflow-wrap:anywhere]",
              render: (log) => actionLabel(log.action),
            },
            {
              key: "type",
              header: "Record Type",
              render: (log) => (
                <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-bold text-slate-700">
                  {detailLabel(log.entityType)}
                </span>
              ),
            },
            {
              key: "details",
              header: "Transaction Details",
              cellClassName:
                "max-w-[32rem] break-words text-slate-700 [overflow-wrap:anywhere]",
              render: (log) =>
                auditSummary(
                  log,
                  workspace.currency,
                  fiscalYearNames.get(log.fiscalYearId ?? ""),
                ),
            },
            {
              key: "year",
              header: "Fiscal Year",
              cellClassName:
                "break-words text-slate-600 [overflow-wrap:anywhere]",
              render: (log) =>
                log.fiscalYearId
                  ? (fiscalYearNames.get(log.fiscalYearId) ??
                    (typeof log.details?.name === "string"
                      ? log.details.name
                      : "Fiscal Year unavailable"))
                  : "All Group Activities",
            },
            {
              key: "date",
              header: "Date & Time",
              headerClassName: "text-right",
              cellClassName:
                "break-words text-right text-slate-500 [overflow-wrap:anywhere] sm:whitespace-nowrap",
              render: (log) => timestamp(log.occurredAt),
            },
          ]}
        />
      </section>
    </div>
  );
}
