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
  }).format(minor / 100);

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
    if (/amountMinor|principalMinor|interestMinor|totalDueMinor/i.test(key)) {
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
      .map(([childKey, childValue]) => detailLabel(childKey) + ": " + String(childValue))
      .join(" · ");
  }
  return String(value);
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
    "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  const rowClass = "flex items-start justify-between gap-3 text-sm";

  return (
    <div className="space-y-6 animate-content-enter">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <section className={ruleCard + " space-y-3"}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            1. Group capacity & currency
          </h3>
          <div className="space-y-2.5">
            <div className={rowClass}>
              <span className="text-slate-500">Currency</span>
              <span className="font-bold text-emerald-700">Philippine Peso (₱ PHP)</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Member capacity</span>
              <span className="font-semibold tabular-nums">{headPool.memberCapacity ?? "Not set"}</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Total head pool</span>
              <span className="font-semibold tabular-nums">
                {headPool.totalAvailable === null ? "Not set" : headPool.totalAvailable + " heads"}
              </span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Allocated heads</span>
              <span className="font-semibold tabular-nums">{headPool.allocated}</span>
            </div>
          </div>
        </section>

        <section className={ruleCard + " space-y-3"}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            2. Contribution policy
          </h3>
          <div className="space-y-2.5">
            <div className={rowClass}>
              <span className="text-slate-500">Rate per head</span>
              <span className="font-semibold">{money(weeklyContributionPerHeadMinor, workspace.currency)}</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Schedule</span>
              <span className="font-semibold">Weekly</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Policy source</span>
              <span className="font-semibold">Group financial settings</span>
            </div>
            <p className="border-t border-slate-100 pt-2 text-xs leading-5 text-slate-500">
              The current application records weekly contributions. Historical transactions retain their recorded amounts.
            </p>
          </div>
        </section>

        <section className={ruleCard + " space-y-3"}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            3. Loan & calculation rules
          </h3>
          <div className="space-y-2.5">
            <div className={rowClass}>
              <span className="text-slate-500">Interest rate</span>
              <span className="font-semibold">{monthlyLoanInterestRatePercent}% monthly</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Method</span>
              <span className="font-semibold">Flat / Simple</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Tier policies</span>
              <span className="font-semibold">{tiers.length} configured</span>
            </div>
            <div className={rowClass}>
              <span className="text-slate-500">Loan eligibility</span>
              <span className="font-semibold">{tiers.filter((tier) => tier.loanEligible).length} eligible tiers</span>
            </div>
          </div>
        </section>
      </div>

      <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl space-y-1">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">Administrator data ownership & backups</h3>
          </div>
          <p className="text-xs leading-5 text-slate-500">
            Financial data for <strong>{workspace.name}</strong> resides in this browser&apos;s IndexedDB.
            Download a complete JSON snapshot for offline custody or connect an administrator-authorized Google Drive account.
          </p>
          <p className="text-[11px] text-slate-400">Workspace ID: {workspace.id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onExportJSON} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
            <Download className="size-3.5" /> Download full group JSON
          </button>
          <button type="button" onClick={onExportCSV} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
            <FileSpreadsheet className="size-3.5" /> Export monthly CSV
          </button>
          <button type="button" onClick={onToggleDrive} disabled={busy} className={"inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 " + (driveConnected ? "border-sky-300 bg-sky-50 text-sky-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}>
            <Cloud className="size-3.5 text-sky-600" /> {driveConnected ? "Google Drive linked" : "Connect Google Drive"}
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-600" />
              <h3 className="text-base font-bold text-slate-900">Complete audit history</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">Append-only record of group actions and financial operations.</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={auditSearch}
              onChange={(event) => setAuditSearch(event.target.value)}
              placeholder="Filter audit events..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">Fiscal year</th>
                <th className="px-4 py-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="transition hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-800">{actionLabel(log.action)}</td>
                  <td className="px-4 py-3"><span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-1 font-bold text-slate-700">{detailLabel(log.entityType)}</span></td>
                  <td className="max-w-[32rem] px-4 py-3 text-slate-700">
                    {(() => {
                      const details = log.details ?? {};
                      const primaryName =
                        details.memberName ??
                        details.name ??
                        details.borrowerName ??
                        details.fiscalYearName;
                      const entries = Object.entries(details).filter(
                        ([key, value]) =>
                          !/^(memberId|loanId|contributionId|currency|memberName|name|borrowerName|fiscalYearName)$/i.test(key) &&
                          value !== undefined &&
                          value !== null,
                      );
                      return (
                        <div className="space-y-1.5">
                          {typeof primaryName === "string" && (
                            <p className="font-semibold text-slate-900">{primaryName}</p>
                          )}
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] leading-5 text-slate-600">
                            {entries.map(([key, value]) => (
                              <span key={key}>
                                <span className="text-slate-400">{detailLabel(key)}:</span>{" "}
                                <span className="font-medium">{detailValue(key, value, workspace.currency)}</span>
                              </span>
                            ))}
                            {!entries.length && typeof primaryName !== "string" && (
                              <span className="text-slate-400">No additional details were saved for this event.</span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{log.fiscalYearId ? fiscalYearNames.get(log.fiscalYearId) ?? (typeof log.details?.name === "string" ? log.details.name : "Fiscal year unavailable") : "Group-wide"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-slate-500">{timestamp(log.occurredAt)}</td>
                </tr>
              ))}
              {!filteredLogs.length && (
                <tr><td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-500">
                  {audit.length ? "No audit events match this filter." : "No audit activity recorded yet."}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
