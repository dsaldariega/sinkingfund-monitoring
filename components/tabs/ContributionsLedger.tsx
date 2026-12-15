"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Search, Sparkles } from "lucide-react";
import type { FiscalYearRecord, WorkspaceRecord } from "@/lib/db/indexed-db";

type LedgerMember = {
  id: string;
  name: string;
  tier: string;
  tierLabel: string;
  allocatedHeads: number;
  dueMinor: number;
  paidMinor: number;
  remainingMinor: number;
  fiscalYearPaidMinor: number;
};

type PaymentStatus = "PAID" | "PARTIAL" | "UNPAID";
type StatusFilter = "ALL" | PaymentStatus;

type Props = {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  currentWeekLabel: string;
  weekStart: string;
  paymentDate: string;
  perHeadMinor: number;
  members: LedgerMember[];
  loading: boolean;
  busy: boolean;
  onWeekChange: (week: string) => void;
  onPaymentDateChange: (date: string) => void;
  onBulkGenerate: () => void;
  onOpenPaymentModal: (memberId: string, remainingMinor: number) => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);

const statusFor = (member: LedgerMember): PaymentStatus => {
  if (member.remainingMinor <= 0) return "PAID";
  return member.paidMinor > 0 ? "PARTIAL" : "UNPAID";
};

const statusStyles: Record<PaymentStatus, string> = {
  PAID: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PARTIAL: "border-amber-200 bg-amber-50 text-amber-800",
  UNPAID: "border-rose-200 bg-rose-50 text-rose-700",
};

export default function ContributionsLedger({
  workspace,
  fiscalYear,
  currentWeekLabel,
  weekStart,
  paymentDate,
  perHeadMinor,
  members,
  loading,
  busy,
  onWeekChange,
  onPaymentDateChange,
  onBulkGenerate,
  onOpenPaymentModal,
}: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const filteredMembers = useMemo(
    () =>
      members.filter((member) => {
        const matchesName = member.name
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase());
        const matchesStatus =
          statusFilter === "ALL" || statusFor(member) === statusFilter;
        return matchesName && matchesStatus;
      }),
    [members, search, statusFilter],
  );

  const counts = useMemo(
    () =>
      members.reduce(
        (result, member) => {
          result[statusFor(member)] += 1;
          return result;
        },
        { PAID: 0, PARTIAL: 0, UNPAID: 0 },
      ),
    [members],
  );

  const totalDue = members.reduce((total, member) => total + member.dueMinor, 0);
  const totalPaid = members.reduce((total, member) => total + member.paidMinor, 0);
  const totalRemaining = members.reduce(
    (total, member) => total + member.remainingMinor,
    0,
  );
  const canRecord = fiscalYear?.status === "active";

  return (
    <div className="space-y-5 animate-content-enter">
      <section className="flex flex-col justify-between gap-4 rounded-2xl bg-emerald-950 p-4 text-emerald-50 sm:flex-row sm:items-center sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-emerald-700 bg-emerald-900">
            <CalendarDays size={19} className="text-emerald-300" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Active Contribution Policy
              </span>
              {fiscalYear && (
                <span className="rounded-md border border-emerald-700 bg-emerald-900 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                  Effective {fiscalYear.startsOn}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-semibold sm:text-base">
              {money(perHeadMinor, workspace.currency)} / head
              <span className="mx-2 text-emerald-700">•</span>
              Weekly (Sunday-start)
              <span className="mx-2 text-emerald-700">•</span>
              Partial payments enabled
            </p>
            <p className="mt-1 text-xs text-emerald-300/80">
              {fiscalYear?.name ?? "No fiscal year selected"} · {currentWeekLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBulkGenerate}
          disabled={busy || !canRecord || !members.length}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={16} />
          Bulk Generate Remaining Dues
        </button>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-md">
          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search member by name..."
            aria-label="Search members"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold text-slate-500">
            Period: <strong className="text-slate-800">{currentWeekLabel}</strong>
          </span>
          {(["ALL", "PAID", "PARTIAL", "UNPAID"] as StatusFilter[]).map((status) => {
            const count =
              status === "ALL" ? members.length : counts[status];
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                aria-pressed={statusFilter === status}
                className={
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition " +
                  (statusFilter === status
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200")
                }
              >
                {status} <span className="ml-1 opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Weekly Contribution Ledger</h3>
            <p className="mt-1 text-xs text-slate-500">
              Member dues, payments, outstanding balances, and fiscal-year totals.
            </p>
          </div>
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Collection week
              <input
                type="date"
                value={weekStart}
                onChange={(event) => onWeekChange(event.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Payment date
              <input
                type="date"
                value={paymentDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => onPaymentDateChange(event.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3.5">Member</th>
                <th className="px-4 py-3.5">Tier</th>
                <th className="px-4 py-3.5 text-center">Heads</th>
                <th className="px-4 py-3.5 text-right">Period Due</th>
                <th className="px-4 py-3.5 text-right">Paid (Period)</th>
                <th className="px-4 py-3.5 text-right">Remaining</th>
                <th className="px-4 py-3.5 text-right">Total FY Paid</th>
                <th className="px-4 py-3.5 text-center">Status</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-sm text-slate-500">
                    Loading contribution ledger...
                  </td>
                </tr>
              ) : filteredMembers.length ? (
                filteredMembers.map((member) => {
                  const status = statusFor(member);
                  return (
                    <tr key={member.id} className="transition hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 font-semibold text-slate-900">
                        {member.name}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                          {member.tierLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center font-medium text-slate-700 tabular-nums">
                        {member.allocatedHeads}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-slate-800 tabular-nums">
                        {money(member.dueMinor, workspace.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                        {money(member.paidMinor, workspace.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-rose-600 tabular-nums">
                        {money(member.remainingMinor, workspace.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-slate-600 tabular-nums">
                        {money(member.fiscalYearPaidMinor, workspace.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className={"inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold " + statusStyles[status]}>
                          {status === "PAID" ? "Paid" : status === "PARTIAL" ? "Partial" : "Unpaid"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={member.remainingMinor <= 0 || !canRecord || busy}
                          onClick={() => onOpenPaymentModal(member.id, member.remainingMinor)}
                          className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          {member.remainingMinor <= 0 ? "Settled" : "Record Payment"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      {members.length ? "No members match these filters" : "No contribution records for this period"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {members.length
                        ? "Try a different name or payment status."
                        : "Assign members to this fiscal year to start the weekly ledger."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Showing {filteredMembers.length} of {members.length} assigned member(s)
          </p>
          <div className="flex flex-wrap gap-4 text-xs font-semibold tabular-nums">
            <span className="text-slate-600">Due: {money(totalDue, workspace.currency)}</span>
            <span className="text-emerald-700">Paid: {money(totalPaid, workspace.currency)}</span>
            <span className="text-rose-600">Remaining: {money(totalRemaining, workspace.currency)}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
